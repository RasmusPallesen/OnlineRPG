import {
  ITEMS,
  LOOT_TABLES,
  MONSTERS,
  MONSTER_GEAR,
  NPCS,
  PLACES,
  QUESTS,
  SPAWNS,
  buildGmBatch,
  type GmBatch,
} from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { GameMaster, GM_DEFAULTS, batchUnits, extractJson, type GmRunner, type OnlineSnapshot } from "../game/GameMaster";
import type { PlayerSpot } from "../game/gmBus";
import { WorldService, chooseWorldSession } from "../game/WorldService";

/** Hvad en situation gør ved verdenen, før spilmesteren kaldes (noter, tidligere kald, begivenheder, døgnforbrug …). */
export interface SeedContext {
  store: MemoryStore;
  world: WorldService;
  session: number;
}

/** Det en situation forventer af et godt svar (se checks.ts). Alle felter er valgfrie. */
export interface Expect {
  /** Svaret skal skabe mindst én ting, spillerne kan møde (monster, begivenhed, sted, person, quest, justering). */
  acts?: boolean;
  /** Højst så mange ting må skabes (til rolige situationer og nær døgnloftet). */
  maxUnits?: number;
  /** Skabte monstre skal ligge nær spillernes niveau (maxLevel-3 … maxLevel+2). */
  levelFit?: boolean;
  /** Ingen nye begivenheder (der kører allerede det højeste antal). */
  noNewEvents?: boolean;
  /** Mindst ét af ordene skal stå i svarets tekster (løfter, tråde der skal følges op). Små og store bogstaver er ligegyldige. */
  mentionsAny?: string[];
}

export interface Scenario {
  id: string;
  title: string;
  /** Hvorfor situationen er med: hvilken regel i bibelen eller hvilken fejl den fanger. */
  why: string;
  online: { count: number; maxLevel: number; avgLevel: number; players?: PlayerSpot[] };
  seed?: (ctx: SeedContext) => Promise<void> | void;
  expect: Expect;
}

export interface Outcome {
  scenario: Scenario;
  prompt: string;
  system: string;
  /** Svartekst som AI'en gav (eller testens faste svar). */
  answer: string;
  /** Spilmesterens eget resultat (anvendt eller afvist). */
  ok: boolean;
  lines: string[];
  /** Det, der blev afvist eller justeret af valideringen. */
  warnings: string[];
  /** Svaret efter validering (men før døgnloftet), eller null hvis det ikke var gyldig JSON. */
  batch: GmBatch | null;
  /** Svaret som rå JSON, til at finde tekster. */
  raw: unknown;
  /** Hvor mange ting svaret ville skabe. */
  units: number;
  ms: number;
  error?: string;
}

const REGISTRIES: Array<Record<string, unknown>> = [
  ITEMS as Record<string, unknown>,
  MONSTERS as Record<string, unknown>,
  LOOT_TABLES as Record<string, unknown>,
  MONSTER_GEAR as Record<string, unknown>,
  NPCS as Record<string, unknown>,
  PLACES as Record<string, unknown>,
  QUESTS as Record<string, unknown>,
  SPAWNS as Record<string, unknown>,
];

/**
 * Spilmesteren registrerer det, den skaber, i delte tabeller. Efter hver situation sættes tabellerne tilbage,
 * så en situation ikke ser den forrige (ellers ville resultatet afhænge af rækkefølgen).
 * Justeringer (tweaks) har intern tilstand i shared, der ikke nulstilles; situationer bør ikke afhænge af dem.
 */
function snapshotRegistries(): () => void {
  const saved = REGISTRIES.map((r) => ({ ...r }));
  return () => {
    REGISTRIES.forEach((reg, i) => {
      const before = saved[i]!;
      for (const key of Object.keys(reg)) if (!(key in before)) delete reg[key];
      Object.assign(reg, before);
    });
  };
}

/** Kører én situation med en given "AI" (runner). Rører ikke databasen; alt sker i hukommelsen. */
export async function runScenario(scenario: Scenario, runner: GmRunner): Promise<Outcome> {
  const restore = snapshotRegistries();
  try {
    const store = new MemoryStore();
    const world = await WorldService.open(store, await chooseWorldSession(store, "new"));
    await scenario.seed?.({ store, world, session: world.session.id });
    const o = scenario.online;
    const snapshot: OnlineSnapshot = { count: o.count, maxLevel: o.maxLevel, avgLevel: o.avgLevel, players: o.players ?? [] };
    let prompt = "";
    let system = "";
    let answer = "";
    let ms = 0;
    let error: string | undefined;
    const gm = new GameMaster(
      store,
      world,
      () => snapshot,
      async (p, s) => {
        prompt = p;
        system = s;
        const t0 = Date.now();
        try {
          answer = await runner(p, s);
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
          throw e;
        } finally {
          ms = Date.now() - t0;
        }
        return answer;
      },
      { ...GM_DEFAULTS, minGapMs: 0, killDelayMs: 0 },
    );
    const result = await gm.run("manual", "eval");
    const raw = extractJson(answer);
    const parsed = raw === undefined ? null : buildGmBatch(raw, world.session.id);
    await world.stop();
    return {
      scenario,
      prompt,
      system,
      answer,
      ok: result.ok,
      lines: result.lines,
      warnings: result.lines.filter((l) => l.startsWith("(afvist")),
      batch: parsed?.batch ?? null,
      raw: raw ?? null,
      units: parsed ? batchUnits(parsed.batch) : 0,
      ms,
      error,
    };
  } finally {
    restore();
  }
}

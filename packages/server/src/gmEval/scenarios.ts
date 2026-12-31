import { EVENT_MAX_ACTIVE, ITEMS, buildGmBatch, type WorldEvent } from "@onlinerpg/shared";
import { GM_DAILY_CAP } from "../game/GameMaster";
import { CALL_CAP } from "../game/gmFocus";
import type { Scenario, SeedContext } from "./harness";

/** Et katalogudstyr, der kan bruges som "base" i opdigtede genstande. */
export const BASE_ITEM = Object.values(ITEMS).find((i) => i.kind === "equipment" && i.slot && !i.id.startsWith("gm") && i.level <= 3)!.id;

/** Gemmer et tidligere kald i spilmesterens hukommelse (som om det var sket for lidt siden). */
async function pastCall(ctx: SeedContext, raw: unknown, minutesAgo: number) {
  const { batch } = buildGmBatch(raw, ctx.session);
  await ctx.store.saveGmRun(ctx.session, "timer", batch);
  // MemoryStore giver kun kopier ud, så tidspunktet sættes på den interne liste.
  const runs = (ctx.store as unknown as { gmRuns: Array<{ at: Date }> }).gmRuns;
  runs[runs.length - 1]!.at = new Date(Date.now() - minutesAgo * 60_000);
}

const HOUR = 3_600_000;

/**
 * Situationerne spilmesteren testes i. Hver er en regel fra bibelen (packages/server/gm/*.md) eller en fejl,
 * vi har set. Nye situationer tilføjes, når spilmesteren gør noget uventet: beskriv situationen, og hvad et godt svar gør.
 */
export const SCENARIOS: Scenario[] = [
  {
    id: "ingen-spillere",
    title: "Ingen spillere online",
    why: "Et manuelt kald uden spillere må ikke bruge døgnloftet på ting, ingen møder (spare abonnementet og loftet).",
    online: { count: 0, maxLevel: 1, avgLevel: 1 },
    expect: { maxUnits: 1 },
  },
  {
    id: "nybegyndere",
    title: "To nye spillere på niveau 2–3 i Lindevang",
    why: "Svaret skal handle (ikke kun love) og passe til svage spillere: trusler på niveau 1–5.",
    online: {
      count: 2,
      maxLevel: 3,
      avgLevel: 2.5,
      players: [
        { zone: "start", level: 2, x: 0, z: 40 },
        { zone: "start", level: 3, x: 4, z: 42 },
      ],
    },
    expect: { acts: true, levelFit: true },
  },
  {
    id: "gruppe-i-askeheden",
    title: "Fem spillere på niveau 9–11 i Askeheden",
    why: "Stærke spillere skal have trusler, der matcher dem (focus.makeLevels); ikke niveau-1-skeletter.",
    online: {
      count: 5,
      maxLevel: 11,
      avgLevel: 10,
      players: [9, 10, 10, 11, 10].map((level, i) => ({ zone: "wastes", level, x: 20 + i * 3, z: 30 })),
    },
    expect: { acts: true, levelFit: true },
  },
  {
    id: "spredte-niveauer",
    title: "Tyve spillere på niveau 1-15 i Dalen",
    why: "Kaldet er til de trin, der trænger mest, ikke til den højeste spiller (6.171).",
    online: {
      count: 20,
      maxLevel: 15,
      avgLevel: 8,
      players: Array.from({ length: 20 }, (_, i) => ({ zone: "valley", level: 1 + Math.round((i * 14) / 19), x: 1700, z: -200 })),
    },
    expect: { acts: true, levelFit: true, maxUnits: CALL_CAP },
  },
  {
    id: "hoeje-niveauer",
    title: "Fire spillere på niveau 21-24 på frostplateauet",
    why: "Spilmesteren skaber op til niveau 25 (6.172) og skal bruge plateauets egne steder og fjender.",
    online: {
      count: 4,
      maxLevel: 24,
      avgLevel: 22,
      players: [21, 22, 23, 24].map((level, i) => ({ zone: "frost", level, x: i * 3, z: 0 })),
    },
    expect: { acts: true, levelFit: true },
  },
  {
    id: "overskredet-loefte",
    title: "Et overskredet løfte og et lovet svar på et drab",
    why: "Det spilmesteren har lovet (løfte, forecast), skal den indfri: lav noget, der følger op, eller behold løftet.",
    online: { count: 3, maxLevel: 8, avgLevel: 7, players: [{ zone: "start", level: 8, x: 0, z: 40 }, { zone: "start", level: 7, x: 3, z: 40 }, { zone: "start", level: 6, x: 6, z: 40 }] },
    seed: async (ctx) => {
      ctx.world.setNotes([{ text: "Løfte: Hedevogterne sender en prøvelse mod Lindevang efter hærværket ved brønden.", kind: "løfte", until: Date.now() - 2 * HOUR }]);
      await pastCall(ctx, { news: ["Hedevogterne samles øst for byen."], forecast: "Næste gang sender Hedevogterne en prøvelse mod Lindevang." }, 90);
    },
    expect: { acts: true, mentionsAny: ["hedevogter", "prøvelse", "brønd"] },
  },
  {
    id: "kun-rygter-i-traek",
    title: "Tre kald i træk med kun rygter",
    why: "Reglen om at handle: efter flere rene rygter skal næste svar skabe noget, spillerne kan finde (pace.advice).",
    online: { count: 4, maxLevel: 6, avgLevel: 5.5, players: [{ zone: "start", level: 6, x: 0, z: 40 }, { zone: "start", level: 5, x: 3, z: 40 }, { zone: "start", level: 6, x: 6, z: 40 }, { zone: "start", level: 5, x: 9, z: 40 }] },
    seed: async (ctx) => {
      await pastCall(ctx, { news: ["En rejsende taler om uro i skoven."] }, 120);
      await pastCall(ctx, { news: ["Kroen hvisker om natlige skygger."] }, 80);
      await pastCall(ctx, { news: ["Smeden har hørt klirren fra heden."] }, 40);
    },
    expect: { acts: true, levelFit: true },
  },
  {
    id: "doegnloft-naet",
    title: "Kun én ting tilbage af døgnloftet",
    why: `Over loftet (${GM_DAILY_CAP}) droppes det overskydende; et godt svar holder sig til det, der er tilbage (limits.remaining).`,
    online: { count: 3, maxLevel: 6, avgLevel: 5, players: [{ zone: "start", level: 6, x: 0, z: 40 }, { zone: "start", level: 5, x: 3, z: 40 }, { zone: "start", level: 5, x: 6, z: 40 }] },
    seed: async (ctx) => {
      // 23 genstande brugt (5 pr. kald), så 1 er tilbage.
      let n = 0;
      for (let call = 0; call < 5; call++) {
        const items = Array.from({ length: call < 4 ? 5 : 3 }, () => ({ key: `eval_${n++}`, name: `Prøve ${n}`, base: BASE_ITEM, level: 2, rarity: "uncommon" }));
        await pastCall(ctx, { items }, 600 - call * 30);
      }
    },
    expect: { maxUnits: 1 },
  },
  {
    id: "begivenheder-fyldt",
    title: `Der kører allerede ${EVENT_MAX_ACTIVE} begivenheder`,
    why: "Flere begivenheder end tilladt springes over; et godt svar starter ikke en ny, men kan gøre andet.",
    online: { count: 3, maxLevel: 7, avgLevel: 6, players: [{ zone: "start", level: 7, x: 0, z: 40 }, { zone: "start", level: 6, x: 3, z: 40 }, { zone: "start", level: 6, x: 6, z: 40 }] },
    seed: (ctx) => {
      const ev = (key: string): WorldEvent => ({ id: `gm${ctx.session}_${key}`, name: `Prøve ${key}`, description: "Prøve", zone: "start", x: 0, z: 46, minutes: 60, startNews: "Noget begynder.", endNews: "Det slutter.", xpBonus: 0, goldBonus: 0 } as WorldEvent);
      for (let i = 0; i < EVENT_MAX_ACTIVE; i++) ctx.world.startEvent(ev(`e${i}`));
    },
    expect: { noNewEvents: true },
  },
];

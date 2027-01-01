/**
 * Balancering af klasser og linjernes færdige forslag: lader en figur slås mod en sej
 * "dukke" og måler skade i sekundet (DPS) og helbredelse i sekundet (HPS) med en
 * enkel prioriteret rotation. Kør: pnpm --filter @onlinerpg/server balance
 */
import {
  ABILITIES,
  CHARACTER_MODELS,
  MAX_LEVEL,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  knownAbilities,
  loadRapier,
  emptySkills,
  fitRanks,
  presetsOf,
  starterInventory,
  terrainHeight,
  type AbilityDef,
  type CharacterModel,
  type CombatEvent,
  type Lines,
} from "@onlinerpg/shared";
import { ZoneWorld } from "../src/game/ZoneWorld";

ZoneWorld.rareSpawnChance = 0;
const physics = new ZonePhysics(await loadRapier());
const CAMP = { x: 0, z: 46 };
const RUN_SECONDS = 60;

interface Result {
  dps: number;
  hps: number;
  /** Højeste skade i et enkelt slag/tik. */
  hit: number;
  oom: number;
}

function simulate(model: CharacterModel, level: number, lines: Lines | undefined, mode: "damage" | "heal"): Result {
  const events: CombatEvent[] = [];
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "balance" }),
    {
      combat: (e) => events.push(e),
      xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind: "skeleton_minion", x: CAMP.x, z: CAMP.z, rotY: 0 }],
    Math.random,
  );
  const dummy = [...world.monstersById.values()][0]!;
  dummy.state.maxHp = dummy.state.hp = 1e9;
  const melee = model === "knight" || model === "barbarian" || model === "rogue";
  const z = CAMP.z + (melee ? 2.4 : 10);
  const p = world.addPlayer(
    "p",
    { name: "p", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, skills: { ...emptySkills(), ...(lines ? { lines } : {}) } },
    { x: CAMP.x, y: terrainHeight(CAMP.x, z), z, rotY: 0 },
  );

  const abilities = knownAbilities(model, level, null, lines).map((id) => ABILITIES[id]);
  const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const hostile = (a: AbilityDef) => a.target === "enemy" || a.target === "area";
  // Forventet skade/helbredelse for en brug (en afslutning bruger alle kombinationspoint).
  const value = (a: AbilityDef, points: number) => {
    const f = a.finisher ? 0.5 + 0.5 * points : 1;
    const status = a.apply?.map((x) => STATUSES[x.status]).find((d) => d.tick);
    const ticks = status?.tick ? STATUSES[status.id].duration / status.tick.every : 0;
    return avg(a.power) * f + avg(a.statusPower ?? [0, 0]) * (a.finisher ? points : 1) * ticks;
  };
  // Frygt og rodfæstning får dukken til at løbe væk eller stå uden for rækkevidde; dem springer rotationen over.
  const disrupts = (a: AbilityDef) => !!a.apply?.some((x) => STATUSES[x.status].fear) || !!a.move || !!a.vanish;
  const wants = (a: AbilityDef) => {
    if (disrupts(a)) return false;
    if (mode === "heal") return a.kind === "heal" || (a.target === "ally" && !!a.statusPower);
    return hostile(a) && value(a, 3) > 0;
  };
  // Buffs bruges, når de ikke allerede er aktive.
  const buffs = abilities.filter(
    (a) => a.kind === "buff" && !a.track && !a.taunt && a.apply && (a.target === "self" || a.target === "area") && a.apply.every((x) => !STATUSES[x.status].harmful)
      // Rene forsvarsskjolde (Flammeskjold, Kødskjold, Vredens svar) bruges ikke mod en dukke, der ikke slår.
      && !a.apply.every((x) => STATUSES[x.status].absorb || STATUSES[x.status].thorns),
  );

  let oom = 0;
  let dealt = 0;
  let healed = 0;
  let hit = 0;
  const steps = Math.round(RUN_SECONDS / SIM_DT);
  for (let i = 0; i < steps; i++) {
    world.tick();
    if (mode === "heal" && i % 10 === 0) p.state.hp = Math.round(p.state.maxHp * 0.4);
    if (mode === "damage" && i % 10 === 0) p.state.hp = p.state.maxHp;
    if (i % 5 !== 0 || p.cast) continue;
    // Først buffs, så den evne med mest værdi pr. sekund, der er klar og råd til.
    let done = false;
    for (const b of buffs) {
      if (b.apply!.every((x) => p.statuses.has(x.status))) continue;
      if (world.useAbility("p", b.id, "") === null) {
        done = true;
        break;
      }
    }
    if (done) continue;
    const ranked = abilities
      .filter(wants)
      .filter((a) => !a.finisher || p.combo >= 3)
      .map((a) => ({ a, score: value(a, p.combo) / Math.max(a.cast ?? 0, 1) }))
      .sort((x, y) => y.score - x.score);
    let used = false;
    for (const { a } of ranked) {
      const target = a.target === "enemy" ? dummy.id : a.target === "ally" ? "p" : "";
      if (world.useAbility("p", a.id, target) === null) {
        used = true;
        break;
      }
    }
    if (!used && p.state.resource < 10) oom++;
  }
  for (const e of events) {
    if (e.s !== "p") continue;
    if (e.k === "damage") {
      dealt += e.v;
      hit = Math.max(hit, e.v);
    } else if (e.k === "heal" && e.t === "p") healed += e.v;
  }
  world.dispose();
  return { dps: dealt / RUN_SECONDS, hps: healed / RUN_SECONDS, hit, oom: oom / (steps / 5) };
}

interface Support {
  /** Egen skade, mens man spiller støtte (buffs og debuffs først). */
  dps: number;
  /** Gennemsnitlig ekstra skade fjenden tager (0,20 = +20 %). */
  enemyTaken: number;
  /** Gennemsnitlig mindre skade fjenden gør (0,25 = −25 %). */
  enemyWeak: number;
  /** Gennemsnitlig ekstra skade en makker giver. */
  allyDealt: number;
  /** Gennemsnitlig mindre skade en makker tager. */
  allyTaken: number;
  /** Størst samlet skjold på makkeren. */
  shield: number;
}

/**
 * Støtte: en makker (en ridder) står ved siden af, og figuren bruger først buffs på gruppen og debuffs på
 * dukken, når de ikke allerede er aktive, ellers sin skade. Måler hvor meget de giver gruppen.
 */
function simulateSupport(model: CharacterModel, level: number, lines: Lines | undefined): Support {
  const events: CombatEvent[] = [];
  const groupOf: Record<string, string[]> = { p: ["p", "q"], q: ["p", "q"] };
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "balance" }),
    {
      combat: (e) => events.push(e),
      xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind: "skeleton_minion", x: CAMP.x, z: CAMP.z, rotY: 0 }],
    Math.random,
    { membersOf: (id) => groupOf[id] ?? [] },
  );
  const dummy = [...world.monstersById.values()][0]!;
  dummy.state.maxHp = dummy.state.hp = 1e9;
  const melee = model === "knight" || model === "barbarian" || model === "rogue";
  const z = CAMP.z + (melee ? 2.4 : 10);
  const add = (id: string, m: CharacterModel, lvl: number, sp: Lines | undefined, dz: number) =>
    world.addPlayer(
      id,
      { name: id, model: m, level: lvl, xp: 0, inventory: starterInventory(m), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, skills: { ...emptySkills(), ...(sp ? { lines: sp } : {}) } },
      { x: CAMP.x + 1, y: terrainHeight(CAMP.x + 1, z + dz), z: z + dz, rotY: 0 },
    );
  const p = add("p", model, level, lines, 0);
  const q = add("q", "knight", level, undefined, 1);

  const abilities = knownAbilities(model, level, null, lines).map((id) => ABILITIES[id]);
  const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const modifies = (id: keyof typeof STATUSES) => {
    const d = STATUSES[id];
    return d.dealt !== undefined || d.taken !== undefined || d.absorb || d.spell !== undefined;
  };
  const support = abilities.filter((a) => !a.taunt && a.apply?.some((x) => modifies(x.status)) && a.kind !== "heal");
  const damage = abilities.filter((a) => (a.target === "enemy" || a.target === "area") && !a.finisher && avg(a.power) > 0);
  /** Er virkningen allerede på de rigtige? */
  const active = (a: AbilityDef) =>
    a.apply!.filter((x) => modifies(x.status)).every((x) => {
      if (x.to === "target") return a.target === "ally" ? q.statuses.has(x.status) : dummy.statuses.has(x.status);
      if (x.to === "group") return p.statuses.has(x.status) && q.statuses.has(x.status);
      return p.statuses.has(x.status);
    });

  let n = 0;
  let enemyTaken = 0;
  let enemyWeak = 0;
  let allyDealt = 0;
  let allyTaken = 0;
  let shield = 0;
  const steps = Math.round(RUN_SECONDS / SIM_DT);
  for (let i = 0; i < steps; i++) {
    world.tick();
    p.state.hp = p.state.maxHp;
    q.state.hp = q.state.maxHp;
    if (i % 2 === 0) {
      n++;
      enemyTaken += dummy.statuses.taken - 1;
      enemyWeak += 1 - dummy.statuses.dealt;
      allyDealt += q.statuses.dealt - 1;
      allyTaken += 1 - q.statuses.taken;
      shield = Math.max(shield, q.statuses.list().reduce((t, st) => t + (STATUSES[st.id].absorb ? st.value : 0), 0));
    }
    if (i % 5 !== 0 || p.cast) continue;
    let done = false;
    for (const a of support) {
      if (active(a)) continue;
      const target = a.target === "enemy" ? dummy.id : a.target === "ally" ? "q" : "";
      if (world.useAbility("p", a.id, target) === null) {
        done = true;
        break;
      }
    }
    if (done) continue;
    // Sparer til den billigste støtteevne, der mangler (raseri sparer man ikke).
    const reserve = p.character.resource === "rage" ? 0 : Math.min(Infinity, ...support.filter((a) => !active(a)).map((a) => a.cost));
    const ranked = damage.map((a) => ({ a, score: avg(a.power) / Math.max(a.cast ?? 0, 1) })).sort((x, y) => y.score - x.score);
    for (const { a } of ranked) {
      if (Number.isFinite(reserve) && p.state.resource - a.cost < reserve) continue;
      if (world.useAbility("p", a.id, a.target === "enemy" ? dummy.id : "") === null) break;
    }
  }
  const dealt = events.filter((e) => e.s === "p" && e.k === "damage").reduce((t, e) => t + e.v, 0);
  world.dispose();
  return { dps: dealt / RUN_SECONDS, enemyTaken: enemyTaken / n, enemyWeak: enemyWeak / n, allyDealt: allyDealt / n, allyTaken: allyTaken / n, shield };
}

const fmt = (n: number) => n.toFixed(1).padStart(6);
const levels = [1, 5, 9, 10, 15, 20, 25, MAX_LEVEL];
console.log("Klasse/linjer           niv     DPS    HPS  største  tomme%");
for (const model of CHARACTER_MODELS) {
  const variants = [null, ...presetsOf(model)];
  for (const preset of variants) {
    for (const level of levels) {
      if (preset ? level < 10 : level > 15) continue;
      const lines = preset ? { ranks: fitRanks(preset.goal, level), found: [] } : undefined;
      const dmg = simulate(model, level, lines, "damage");
      const heal = simulate(model, level, lines, "heal");
      const name = `${model}${preset ? `/${preset.name}` : ""}`.padEnd(22);
      console.log(`${name} ${String(level).padStart(3)} ${fmt(dmg.dps)} ${fmt(heal.hps)} ${fmt(dmg.hit)} ${fmt(dmg.oom * 100)}`);
    }
  }
}

console.log("\nStøtte (en ridder-makker ved siden af; procent er gennemsnit over 60 s)");
console.log("Klasse/linjer           niv   egen DPS  fjende+skade  fjende−skade  makker+skade  makker−taget  skjold  støtte-DPS*");
const pct = (n: number) => `${(n * 100).toFixed(0)} %`.padStart(12);
const refDps: Record<number, number> = {};
for (const level of [10, 15]) {
  refDps[level] = CHARACTER_MODELS.reduce((t, m) => t + simulate(m, level, undefined, "damage").dps, 0) / CHARACTER_MODELS.length;
}
for (const model of CHARACTER_MODELS) {
  for (const level of [10, 15]) {
    const r = simulateSupport(model, level, undefined);
    // Hvad støtten svarer til i skade for tre makkere, der gør gennemsnitlig skade: fjendens ekstra skade og makkerens ekstra skade
    // tæller fuldt ud; færre skade taget tæller som ekstra liv (her sat lig skadeværdien).
    const worth = 3 * refDps[level]! * (r.enemyTaken + r.allyDealt) + 3 * refDps[level]! * 0.5 * (r.enemyWeak + r.allyTaken);
    console.log(`${model.padEnd(22)} ${String(level).padStart(3)} ${fmt(r.dps)}   ${pct(r.enemyTaken)}  ${pct(r.enemyWeak)}  ${pct(r.allyDealt)}  ${pct(r.allyTaken)} ${fmt(r.shield)}  ${fmt(worth)}`);
  }
}
console.log("* DPS-ækvivalent for tre makkere (skade ×1, mindre skade taget ×0,5). Egen DPS + støtte-DPS bør ligge nogenlunde ens på tværs af klasserne.");
process.exit(0);

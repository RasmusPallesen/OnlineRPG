/**
 * Balancering af klasser og specialiseringer: lader en figur slås mod en sej
 * "dukke" og måler skade i sekundet (DPS) og helbredelse i sekundet (HPS) med en
 * enkel prioriteret rotation. Kør: pnpm --filter @onlinerpg/server balance
 */
import {
  ABILITIES,
  CHARACTER_MODELS,
  NO_ATTRIBUTES,
  SIM_DT,
  SPECS,
  SPEC_LEVEL,
  STATUSES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  knownAbilities,
  loadRapier,
  specsFor,
  starterInventory,
  terrainHeight,
  type AbilityDef,
  type CharacterModel,
  type CombatEvent,
  type SpecId,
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

function simulate(model: CharacterModel, level: number, spec: SpecId | null, mode: "damage" | "heal"): Result {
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
    { name: "p", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec },
    { x: CAMP.x, y: terrainHeight(CAMP.x, z), z, rotY: 0 },
  );

  const abilities = knownAbilities(model, level, spec).map((id) => ABILITIES[id]);
  const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const hostile = (a: AbilityDef) => a.target === "enemy" || a.target === "area";
  // Forventet skade/helbredelse for en brug (en afslutning bruger alle kombinationspoint).
  const value = (a: AbilityDef, points: number) => {
    const f = a.finisher ? 0.5 + 0.5 * points : 1;
    const status = a.apply?.map((x) => STATUSES[x.status]).find((d) => d.tick);
    const ticks = status?.tick ? STATUSES[status.id].duration / status.tick.every : 0;
    return avg(a.power) * f + avg(a.statusPower ?? [0, 0]) * (a.finisher ? points : 1) * ticks;
  };
  const wants = (a: AbilityDef) => {
    if (mode === "heal") return a.kind === "heal" || (a.target === "ally" && !!a.statusPower);
    return hostile(a) && value(a, 3) > 0;
  };
  // Buffs bruges, når de ikke allerede er aktive.
  const buffs = abilities.filter((a) => a.kind === "buff" && !a.taunt && a.apply && (a.target === "self" || a.target === "area"));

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

const fmt = (n: number) => n.toFixed(1).padStart(6);
const levels = [1, 5, 9, SPEC_LEVEL, 15, 20];
console.log("Klasse/spec            niv     DPS    HPS  største  tomme%");
for (const model of CHARACTER_MODELS) {
  const variants: Array<SpecId | null> = [null, ...specsFor(model).map((s) => s.id)];
  for (const spec of variants) {
    for (const level of levels) {
      if (spec && level < SPEC_LEVEL) continue;
      if (!spec && level >= SPEC_LEVEL && variants.length > 1 && level > 15) continue;
      const dmg = simulate(model, level, spec, "damage");
      const heal = simulate(model, level, spec, "heal");
      const name = `${model}${spec ? `/${SPECS[spec].name}` : ""}`.padEnd(22);
      console.log(`${name} ${String(level).padStart(3)} ${fmt(dmg.dps)} ${fmt(heal.hps)} ${fmt(dmg.hit)} ${fmt(dmg.oom * 100)}`);
    }
  }
}
process.exit(0);

/**
 * Grupper: en figur trækker en hel monsterlejr (alle står tæt, og naboerne
 * kommer til hjælp via social aggro) og skal slå dem alle ihjel. Måler hvor
 * ofte figuren dør, hvor længe det tager, og hvad der er tilbage.
 * Kør: pnpm --filter @onlinerpg/server groups
 *   LEVELS=5,8  GEAR=none|uncommon|rare|epic  SEEDS=6  CAMPS=nord,øst  CLASSES=knight,mage
 */
import {
  ABILITIES,
  ATTRIBUTE_IDS,
  CHARACTER_MODELS,
  CLASSES,
  ITEMS,
  MONSTERS,
  MONSTER_CAMPS,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  WASTES_CAMPS,
  ZONES,
  ZonePhysics,
  ZoneState,
  attributePoints,
  emptyQuestLog,
  knownAbilities,
  loadRapier,
  monsterSpawnPoints,
  starterInventory,
  type AbilityDef,
  type CharacterModel,
  type MonsterCamp,
  type ZoneId,
} from "@onlinerpg/shared";
import { ZoneWorld } from "../src/game/ZoneWorld";
import type { MonsterEntity } from "../src/game/MonsterEntity";

ZoneWorld.rareSpawnChance = 0;
const rapier = await loadRapier();
const physics: Record<string, ZonePhysics> = {};
const physicsFor = (zone: ZoneId) => (physics[zone] ??= new ZonePhysics(rapier, ZONES[zone]));

const SEEDS = Number(process.env.SEEDS ?? 6);
const TIERS = ["common", "uncommon", "rare", "epic"] as const;
const GEAR = (process.env.GEAR ?? "rare") as "none" | (typeof TIERS)[number];
const LIMIT_SECONDS = 120;
/** Hvilke lejre der prøves, og hvilke zoner de ligger i. */
const CAMPS: Array<{ zone: ZoneId; camp: MonsterCamp }> = [
  ...MONSTER_CAMPS.map((camp) => ({ zone: "start" as ZoneId, camp })),
  ...WASTES_CAMPS.map((camp) => ({ zone: "wastes" as ZoneId, camp })),
];

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function geared(model: CharacterModel, level: number) {
  const inv = starterInventory(model);
  inv.bag[0] = { id: level >= 8 ? "potion" : "minor_potion", n: 4 };
  if (GEAR === "none") return inv;
  const max = TIERS.indexOf(GEAR);
  const score = (id: string) => {
    const st = ITEMS[id]!.stats ?? {};
    return (st.power ?? 0) * 1.5 + (st.armor ?? 0) + (st.health ?? 0) * 0.5 + ATTRIBUTE_IDS.reduce((n, a) => n + (st[a] ?? 0) * 2, 0);
  };
  for (const slot of ["mainHand", "offHand", "head", "chest", "legs"] as const) {
    const best = Object.values(ITEMS)
      .filter((d) => d.kind === "equipment" && d.slot === slot && d.level <= level && TIERS.indexOf(d.rarity) <= max && (!d.classes || d.classes.includes(model)))
      .sort((a, b) => score(b.id) - score(a.id))[0];
    if (best) inv.equipment[slot] = best.id;
  }
  if (inv.equipment.mainHand && ITEMS[inv.equipment.mainHand]!.twoHanded) delete inv.equipment.offHand;
  return inv;
}

function invested(model: CharacterModel, level: number) {
  const attributes = { ...NO_ATTRIBUTES };
  attributes[CLASSES[model].spellStat ?? CLASSES[model].weaponStat ?? "str"] = attributePoints(level);
  return attributes;
}

interface Outcome {
  won: boolean;
  died: boolean;
  seconds: number;
  hpEnd: number;
  resourceEnd: number;
  potions: number;
  killed: number;
  kinds: Record<string, number>;
}

function pull(model: CharacterModel, level: number, zone: ZoneId, camp: MonsterCamp, seed: number): Outcome {
  const phys = physicsFor(zone);
  const points = monsterSpawnPoints([camp]);
  const random = seeded(seed * 7919 + level);
  const world = new ZoneWorld(
    phys,
    new ZoneState({ zoneId: "groups" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    points,
    random,
  );
  const monsters = [...world.monstersById.values()];
  const melee = model === "knight" || model === "barbarian" || model === "rogue";
  const spawn = phys.zone.spawn;
  // Begynd ved den, der står tættest på ankomsten.
  monsters.sort((a, b) => Math.hypot(a.body.state.x - spawn.x, a.body.state.z - spawn.z) - Math.hypot(b.body.state.x - spawn.x, b.body.state.z - spawn.z));
  const first = monsters[0]!;
  const standOff = melee ? 2.2 : 13;
  // Find en retning, hvor figuren står frit og kan se det første monster.
  const f = first.body.state;
  let px = f.x;
  let pz = f.z + standOff;
  for (let k = 0; k < 16; k++) {
    const a = Math.atan2(spawn.x - f.x, spawn.z - f.z) + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    const x = f.x + Math.sin(a) * standOff;
    const z = f.z + Math.cos(a) * standOff;
    const pos = { x, y: phys.heightAt(x, z) + 0.05, z };
    if (!world.nav.isBlocked(x, z) && world.hasLineOfSight(pos, f)) {
      px = x;
      pz = z;
      break;
    }
  }
  const p = world.addPlayer(
    "p",
    { name: "p", model, level, xp: 0, inventory: geared(model, level), quests: emptyQuestLog(), attributes: invested(model, level), spec: null, actionBar: null },
    { x: px, y: phys.heightAt(px, pz), z: pz, rotY: Math.atan2(f.x - px, f.z - pz) },
  );
  const s = p.state;
  const rage = CLASSES[model].resource === "rage";
  const abilities = knownAbilities(model, level, null).map((id) => ABILITIES[id]);
  const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const value = (a: AbilityDef, points: number) => {
    const f = a.finisher ? 0.5 + 0.5 * points : 1;
    const status = a.apply?.map((x) => STATUSES[x.status]).find((x) => x.tick);
    const ticks = status?.tick ? status.duration / status.tick.every : 0;
    return avg(a.power) * f + avg(a.statusPower ?? [0, 0]) * (a.finisher ? points : 1) * ticks;
  };
  const damaging = abilities.filter((a) => (a.target === "enemy" || a.target === "area") && value(a, 3) > 0);
  const heals = abilities.filter((a) => a.kind === "heal" && (a.target === "self" || a.target === "ally"));
  const buffs = abilities.filter((a) => a.kind === "buff" && !a.track && !a.taunt && a.apply && a.target === "self");
  const taunts = abilities.filter((a) => a.taunt && a.target === "enemy");

  let potions = 0;
  let killed = 0;
  let t = 0;
  const limit = LIMIT_SECONDS / SIM_DT;
  const alive = () => monsters.filter((m) => m.alive);
  for (let i = 0; i < limit && alive().length > 0 && !s.dead; i++) {
    world.tick();
    t += SIM_DT;
    if (i % 3 !== 0 || p.cast) continue;
    const use = (a: AbilityDef, target: string) => world.useAbility("p", a.id, target);
    // Drik en drik, når livet er lavt.
    if (s.hp < s.maxHp * 0.35 && world.potionCooldown("p") === 0) {
      const idx = p.inventory.bag.findIndex((b) => b && ITEMS[b.id]?.heal);
      if (idx >= 0) {
        world.inventoryAction("p", { op: "use", i: idx });
        potions++;
        continue;
      }
    }
    if (s.hp < s.maxHp * 0.45 && heals.some((h) => use(h, h.target === "ally" ? "p" : "") === null)) continue;
    if (buffs.some((b) => !b.apply!.every((x) => p.statuses.has(x.status)) && use(b, "") === null)) continue;
    if (p.gcdUntil > world.time) continue;

    // Mål: den svageste af dem, der er i kamp (eller nærmest).
    const engaged = alive().filter((m) => m.ai === "chase");
    const pool = engaged.length > 0 ? engaged : alive();
    const target: MonsterEntity | undefined = pool.sort((a, b) => a.state.hp - b.state.hp)[0];
    if (!target) break;
    if (melee) {
      const t0 = target.body.state;
      const here = p.body.state;
      if (Math.hypot(t0.x - here.x, t0.z - here.z) > 3.5) {
        const ex = t0.x + (here.x - t0.x) * 0.5;
        const ez = t0.z + (here.z - t0.z) * 0.5;
        p.body.setPosition(ex, phys.heightAt(ex, ez) + 0.05, ez);
      }
    }
    // Hvis der er flere tæt på, hjælper en tank-udfordring: brug den på mål, der ikke går efter en selv.
    const loose = engaged.find((m) => m.state.target !== "p");
    if (loose && taunts.some((a) => use(a, loose.id) === null)) continue;
    const crowd = engaged.length >= 2;
    const ranked = damaging
      .filter((a) => !a.finisher || p.combo >= 3)
      .filter((a) => a.target !== "area" || crowd)
      .map((a) => ({ a, score: value(a, p.combo) * (a.target === "area" ? Math.min(engaged.length, 4) : 1) / Math.max(a.cast ?? 0, 1) }))
      .sort((x, y) => y.score - x.score);
    for (const { a } of ranked) {
      const r = use(a, a.target === "enemy" ? target.id : "");
      if (r === null) break;
    }
    killed = monsters.length - alive().length;
  }
  killed = monsters.length - alive().length;
  const out: Outcome = {
    won: alive().length === 0 && !s.dead,
    died: s.dead,
    seconds: t,
    hpEnd: s.dead ? 0 : s.hp / s.maxHp,
    resourceEnd: s.resource / s.maxResource,
    potions,
    killed,
    kinds: Object.fromEntries(
      [...new Set(monsters.map((m) => m.state.kind as string))].map((k) => [k, monsters.filter((m) => m.state.kind === k && !m.alive).length]),
    ),
  };
  world.dispose();
  return out;
}

/**
 * QUESTS=1: Askehedens quests. For hver quest med drabsmål trækkes de lejre, hvor målet findes; ud fra
 * drab pr. træk, dødschance og tid skønnes hvor mange træk, hvor lang tid og hvor stor en risiko questen er.
 */
async function questMode() {
  const { QUESTS, NPCS } = await import("@onlinerpg/shared");
  const classesQ = (process.env.CLASSES?.split(",") ?? CHARACTER_MODELS) as CharacterModel[];
  console.log(`quests (udstyr ${GEAR}, ${SEEDS} kørsler pr. lejr).`);
  console.log("quest                      niv  klasse     træk  minutter  dødsrisiko  drik/træk");
  for (const q of Object.values(QUESTS)) {
    if (NPCS[q.giver]?.zone !== "wastes") continue;
    const kill = q.objectives.filter((o) => o.type === "kill") as Array<{ type: "kill"; monster: string; count: number }>;
    const level = levels.length > 0 ? levels[0]! : q.level;
    for (const model of classesQ) {
      // Træk en hel lejr ad gangen; bedste lejr = den med flest af målet pr. sekund og færrest dødsfald.
      let best: { pulls: number; minutes: number; risk: number; potions: number } | null = null;
      for (const { zone, camp } of CAMPS) {
        if (zone !== "wastes" || !kill.every((o) => camp.monsters.includes(o.monster as never))) continue;
        const rs: Outcome[] = [];
        for (let seed = 1; seed <= SEEDS; seed++) rs.push(pull(model, level, zone, camp, seed));
        const mean = (f: (o: Outcome) => number) => rs.reduce((n, o) => n + f(o), 0) / rs.length;
        const perPull = Math.min(...kill.map((o) => mean((r) => r.kinds[o.monster] ?? 0) / o.count));
        if (perPull <= 0) continue;
        const pulls = Math.ceil(1 / perPull);
        const pd = mean((r) => (r.died ? 1 : 0));
        const cand = {
          pulls,
          // 25 s til at samle bytte, hvile og gå til næste træk.
          minutes: (pulls * (mean((r) => r.seconds) + 25)) / 60,
          risk: 1 - (1 - pd) ** pulls,
          potions: mean((r) => r.potions),
        };
        if (!best || cand.risk < best.risk || (cand.risk === best.risk && cand.minutes < best.minutes)) best = cand;
      }
      if (!best) continue;
      console.log(
        `${q.id.padEnd(26)} ${String(level).padStart(3)}  ${model.padEnd(9)} ${String(best.pulls).padStart(5)} ${best.minutes.toFixed(1).padStart(9)} ${pct(best.risk).padStart(10)} ${best.potions.toFixed(1).padStart(10)}`,
      );
    }
  }
  process.exit(0);
}
const levels = (process.env.LEVELS ?? "").split(",").filter(Boolean).map(Number);
const classes = (process.env.CLASSES?.split(",") ?? CHARACTER_MODELS) as CharacterModel[];
const only = process.env.CAMPS?.split(",");
const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);
if (process.env.QUESTS) await questMode();

console.log(`udstyr: ${GEAR}, ${SEEDS} kørsler pr. felt.`);
console.log("zone    lejr          antal  niv  klasse     vandt  døde  tid-s  liv.slut  ress.slut  drikke");
for (const { zone, camp } of CAMPS) {
  if (only && !only.includes(camp.id)) continue;
  const top = Math.max(...camp.monsters.map((k) => MONSTERS[k].level));
  const lv = levels.length > 0 ? levels : [top, top + 2];
  for (const level of lv) {
    for (const model of classes) {
      const results: Outcome[] = [];
      for (let seed = 1; seed <= SEEDS; seed++) results.push(pull(model, level, zone, camp, seed));
      const mean = (f: (o: Outcome) => number) => results.reduce((n, o) => n + f(o), 0) / results.length;
      console.log(
        `${zone.padEnd(7)} ${camp.id.padEnd(13)} ${String(camp.monsters.length).padStart(5)}  ${String(level).padStart(3)}  ${model.padEnd(9)} ${pct(mean((o) => (o.won ? 1 : 0)))} ${pct(mean((o) => (o.died ? 1 : 0)))} ${mean((o) => o.seconds).toFixed(0).padStart(6)} ${pct(mean((o) => o.hpEnd)).padStart(9)} ${pct(mean((o) => o.resourceEnd)).padStart(10)} ${mean((o) => o.potions).toFixed(1).padStart(7)}`,
      );
    }
  }
}
process.exit(0);

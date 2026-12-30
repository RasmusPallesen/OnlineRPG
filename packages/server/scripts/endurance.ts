/**
 * Udholdenhed: en figur tager monstre af sit eget niveau ét efter ét med kun en
 * kort gåtur imellem (ingen hvile), og vi måler, hvor meget energi/mana og liv
 * der er tilbage, og hvor tit figuren ikke havde råd til sin bedste evne.
 * Kør: pnpm --filter @onlinerpg/server endurance
 */
import {
  ABILITIES,
  ATTRIBUTE_IDS,
  ITEMS,
  CLASSES,
  CHARACTER_MODELS,
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  attributePoints,
  emptyQuestLog,
  knownAbilities,
  loadRapier,
  starterInventory,
  terrainHeight,
  type AbilityDef,
  type CharacterModel,
  type MonsterKind,
} from "@onlinerpg/shared";
import { ZoneWorld } from "../src/game/ZoneWorld";
import type { PlayerEntity } from "../src/game/PlayerEntity";

ZoneWorld.rareSpawnChance = 0;
const physics = new ZonePhysics(await loadRapier());
const CAMP = { x: 0, z: 46 };
/** Monstre i træk. */
const PULLS = Number(process.env.PULLS ?? 8);
/** Sekunder fra et monster dør, til næste angriber (gåtur, stadig "i kamp"). */
const GAP = Number(process.env.GAP ?? 4);
const SEEDS = Number(process.env.SEEDS ?? 3);
/** Læg alle frie point i klassens hovedattribut (som en rigtig spiller). ATTR=0 slår det fra. */
const INVEST = process.env.ATTR !== "0";

interface Carry {
  hp: number;
  resource: number;
  statuses: PlayerEntity["statuses"] | null;
}

interface Fight {
  seconds: number;
  died: boolean;
  /** Ressource (andel af max) ved kampens slutning. */
  resourceEnd: number;
  /** Laveste ressource (andel) under kampen. */
  resourceMin: number;
  hpEnd: number;
  /** Andel af beslutninger, hvor bedste evne var klar men for dyr. */
  starved: number;
  spent: number;
}

function invested(model: CharacterModel, level: number) {
  const attributes = { ...NO_ATTRIBUTES };
  if (INVEST) attributes[CLASSES[model].spellStat ?? CLASSES[model].weaponStat ?? "str"] = attributePoints(level);
  return attributes;
}

const TIERS = ["common", "uncommon", "rare", "epic"] as const;
/** GEAR=uncommon|rare|epic: figuren bærer det bedste udstyr af den sjældenhed (og lavere), som niveauet tillader. */
const GEAR = (process.env.GEAR ?? "none") as "none" | (typeof TIERS)[number];

function geared(model: CharacterModel, level: number) {
  const inv = starterInventory(model);
  if (GEAR === "none") return inv;
  const max = TIERS.indexOf(GEAR);
  const score = (id: string) => {
    const st = ITEMS[id]!.stats ?? {};
    return (st.power ?? 0) * 1.5 + (st.armor ?? 0) + (st.health ?? 0) * 0.5 + ATTRIBUTE_IDS.reduce((n, a) => n + (st[a] ?? 0) * 2, 0);
  };
  for (const slot of ["mainHand", "offHand", "head", "chest", "legs"] as const) {
    const options = Object.values(ITEMS).filter(
      (d) => d.kind === "equipment" && d.slot === slot && d.level <= level && TIERS.indexOf(d.rarity) <= max && (!d.classes || d.classes.includes(model)),
    );
    const best = options.sort((a, b) => score(b.id) - score(a.id))[0];
    if (best) inv.equipment[slot] = best.id;
  }
  if (inv.equipment.mainHand && ITEMS[inv.equipment.mainHand]!.twoHanded) delete inv.equipment.offHand;
  return inv;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function fight(model: CharacterModel, level: number, kind: MonsterKind, carry: Carry | null, random: () => number): Fight & { carry: Carry } {
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "endurance" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind, x: CAMP.x, z: CAMP.z, rotY: 0 }],
    random,
  );
  const monster = [...world.monstersById.values()][0]!;
  const melee = model === "knight" || model === "barbarian" || model === "rogue";
  const z = CAMP.z + (melee ? 2.2 : 12);
  const p = world.addPlayer(
    "p",
    { name: "p", model, level, xp: 0, inventory: geared(model, level), quests: emptyQuestLog(), attributes: invested(model, level), spec: null },
    { x: CAMP.x, y: terrainHeight(CAMP.x, z), z, rotY: 0 },
  );
  const s = p.state;
  if (carry) {
    s.hp = carry.hp;
    s.resource = carry.resource;
    p.lastCombatAt = 0;
  }
  const rage = CLASSES[model].resource === "rage";
  const abilities = knownAbilities(model, level, null).map((id) => ABILITIES[id]);
  const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const value = (a: AbilityDef, points: number) => {
    const f = a.finisher ? 0.5 + 0.5 * points : 1;
    const status = a.apply?.map((x) => STATUSES[x.status]).find((d) => d.tick);
    const ticks = status?.tick ? status.duration / status.tick.every : 0;
    return avg(a.power) * f + avg(a.statusPower ?? [0, 0]) * (a.finisher ? points : 1) * ticks;
  };
  const damaging = abilities.filter((a) => (a.target === "enemy" || a.target === "area") && value(a, 3) > 0);
  const heals = abilities.filter((a) => a.kind === "heal" && (a.target === "self" || a.target === "ally"));
  const buffs = abilities.filter((a) => a.kind === "buff" && !a.track && !a.taunt && a.apply && a.target === "self");

  let decisions = 0;
  let starved = 0;
  let resourceMin = s.resource / s.maxResource;
  const start = s.resource;
  let spent = 0;
  let last = s.resource;
  let t = 0;
  const limit = 120 / SIM_DT;
  for (let i = 0; i < limit && !monster.state.dead && !s.dead; i++) {
    world.tick();
    t += SIM_DT;
    if (s.resource < last) spent += last - s.resource;
    last = s.resource;
    resourceMin = Math.min(resourceMin, s.resource / s.maxResource);
    if (i % 3 !== 0 || p.cast) continue;
    const use = (a: AbilityDef, target: string) => world.useAbility("p", a.id, target);
    // Hel sig selv under 40 % liv.
    if (s.hp < s.maxHp * 0.4) {
      if (heals.some((h) => use(h, h.target === "ally" ? "p" : "") === null)) continue;
    }
    if (buffs.some((b) => !b.apply!.every((x) => p.statuses.has(x.status)) && use(b, "") === null)) continue;
    const ranked = damaging
      .filter((a) => !a.finisher || p.combo >= 3)
      .map((a) => ({ a, score: value(a, p.combo) / Math.max(a.cast ?? 0, 1) }))
      .sort((x, y) => y.score - x.score);
    if (p.gcdUntil > world.time) continue;
    decisions++;
    let first = true;
    for (const { a } of ranked) {
      const r = use(a, a.target === "enemy" ? monster.id : "");
      if (r === null) break;
      if (r === "resource" && first && !rage) starved++;
      if (r !== "cooldown") first = false;
    }
  }
  const died = s.dead;
  // Gåturen til næste monster: stadig i kamp de første sekunder.
  for (let i = 0; i < GAP / SIM_DT && !died; i++) world.tick();
  const result: Fight & { carry: Carry } = {
    seconds: t,
    died,
    resourceEnd: s.resource / s.maxResource,
    resourceMin,
    hpEnd: s.hp / s.maxHp,
    starved: decisions ? starved / decisions : 0,
    spent: spent || Math.max(0, start - s.resource),
    carry: { hp: s.hp, resource: s.resource, statuses: null },
  };
  world.dispose();
  return result;
}

/** Monster af (nærmest under) figurens niveau, ikke elite. */
function monsterFor(level: number): MonsterKind {
  const list = Object.values(MONSTERS).filter((m) => !m.elite && !m.rare && m.level <= level).sort((a, b) => b.level - a.level);
  return (list[0] ?? Object.values(MONSTERS)[0]!).kind;
}

const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);
const levels = (process.env.LEVELS ?? "1,3,5,7,9").split(",").map(Number);
console.log(`udstyr: ${GEAR}.`);
console.log(`${PULLS} monstre i træk, ${GAP}s gåtur imellem, ${SEEDS} kørsler hver, point ${INVEST ? "i hovedattribut" : "ikke brugt"}.`);
console.log("klasse     niv monster            kamp-s  forbrug/kamp  ress.slut  ress.min  liv.slut  for-dyr  døde  tom-i-kamp");
for (const model of CHARACTER_MODELS) {
  for (const level of levels) {
    const kind = (process.env.MONSTER as MonsterKind | undefined) ?? monsterFor(level);
    const all: Fight[] = [];
    let deaths = 0;
    let minRes = 1;
    let endRes = 0;
    let endHp = 0;
    let firstEmpty = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const random = seeded(seed * 7919 + level);
      let carry: Carry | null = null;
      let last: Fight | null = null;
      let empty = PULLS + 1;
      for (let n = 0; n < PULLS; n++) {
        const f = fight(model, level, kind, carry, random);
        all.push(f);
        if (f.resourceMin < 0.1 && empty > PULLS) empty = n + 1;
        minRes = Math.min(minRes, f.resourceMin);
        last = f;
        if (f.died) {
          deaths++;
          break;
        }
        carry = f.carry;
      }
      endRes += last!.resourceEnd / SEEDS;
      endHp += last!.hpEnd / SEEDS;
      firstEmpty += empty / SEEDS;
    }
    const mean = (k: keyof Fight) => all.reduce((sum, f) => sum + Number(f[k]), 0) / all.length;
    console.log(
      `${model.padEnd(10)} ${String(level).padStart(3)} ${kind.padEnd(18)} ${mean("seconds").toFixed(1).padStart(6)} ${mean("spent").toFixed(0).padStart(13)} ${pct(endRes).padStart(10)} ${pct(minRes).padStart(9)} ${pct(endHp).padStart(9)} ${pct(mean("starved")).padStart(8)} ${String(deaths).padStart(5)}  ${CLASSES[model].resource === "rage" ? "     -" : firstEmpty > PULLS ? "aldrig" : firstEmpty.toFixed(1).padStart(6)}`,
    );
  }
}
process.exit(0);

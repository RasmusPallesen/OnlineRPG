/**
 * Sværhedsgrad (6.199): hvor let hver klasse vinder over en fjende på eget niveau, over stærkere fjender, over to ad
 * gangen og over bosser, alene og i gruppe. Figuren har de færdige opsætninger af linjer, alle point i hovedattributten,
 * udstyr på niveauet på alle pladser og drikke, og den undgår alle varslede slag. Det er altså en dygtig spiller, men en,
 * der ikke løber fra fjenden. Viser den bedste af opsætningerne.
 * Kør: pnpm --filter @onlinerpg/server duels
 *   LEVELS=5,10,15,20,25  CLASSES=rogue  GEAR=common|uncommon|rare|epic  SEEDS=2  PART=alene|boss|gruppe|flok  KIND=bone_scribe
 */
import {
  ABILITIES, ATTRIBUTE_IDS, CHARACTER_MODELS, CLASSES, EQUIP_SLOTS, ITEMS, MIN_RANGED_DISTANCE, MONSTERS, NO_ATTRIBUTES, SIM_DT, STATUSES, ZonePhysics, ZoneState,
  attributePoints, castCost, crossesOf, emptyQuestLog, emptySkills, fitRanks, fitsSlot, isRangedAbility, knownAbilities, loadRapier, openingMet, presetsOf, starterInventory,
  terrainHeight, versionsFor, weaponOfDef, type AbilityDef, type CharacterModel, type LineRanks, type MonsterKind,
} from "@onlinerpg/shared";
import { ZoneWorld } from "../src/game/ZoneWorld";
import type { PlayerEntity } from "../src/game/PlayerEntity";

ZoneWorld.rareSpawnChance = 0;
const physics = new ZonePhysics(await loadRapier());
const AT = { x: 0, z: 46 };
const list = (name: string, all: string) => (process.env[name] ?? all).split(",");
const TIERS = ["common", "uncommon", "rare", "epic"];
const GEAR = TIERS.indexOf(process.env.GEAR ?? "uncommon");
const SEEDS = Number(process.env.SEEDS ?? 2);
const LEVELS = list("LEVELS", "5,10,15,20,25").map(Number);
const MODELS = list("CLASSES", CHARACTER_MODELS.join(",")) as CharacterModel[];
const LIMIT = 240;
const TRACE = !!process.env.TRACE;
const avg = (r: readonly [number, number] | undefined) => (r ? (r[0] + r[1]) / 2 : 0);
const seeded = (seed: number) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); };
const mainStat = (m: CharacterModel) => CLASSES[m].spellStat ?? CLASSES[m].weaponStat ?? "str";

/** Det bedste udstyr på niveauet, som klassen går efter. Våbnene passer til linjerne. */
function geared(model: CharacterModel, level: number, ranks: LineRanks) {
  const inv = starterInventory(model);
  const tank = model === "knight" && ranks.shield >= ranks.greatsword;
  const score = (id: string) => {
    const s = ITEMS[id]!.stats ?? {};
    return (s.power ?? 0) + (s[mainStat(model)] ?? 0) * 3 + (s.health ?? 0) * 0.25 + (s.armor ?? 0) * (tank ? 2 : 0.8) + ATTRIBUTE_IDS.reduce((n, a) => n + (s[a] ?? 0) * 0.3, 0);
  };
  const two = (model === "knight" && ranks.greatsword > Math.max(ranks.shield, ranks.sword)) || (model === "barbarian" && ranks.greataxe >= ranks.twinaxe);
  for (const slot of EQUIP_SLOTS) {
    const best = Object.values(ITEMS)
      .filter((d) => d.kind === "equipment" && fitsSlot(d, slot) && d.level <= level && TIERS.indexOf(d.rarity) <= GEAR && !d.burn && !d.id.startsWith("gm") && versionsFor(d.id, model).includes(d.id))
      .filter((d) => {
        const w = weaponOfDef(d);
        if (slot === "mainHand") return model === "rogue" ? w?.kind === "melee" : model === "knight" || model === "barbarian" ? !!d.twoHanded === two : true;
        if (slot === "offHand") return !two && (model === "knight" ? !!d.stats?.armor : model === "barbarian" || model === "rogue" ? w?.kind === "melee" : true);
        return true;
      })
      .sort((a, b) => score(b.id) - score(a.id))[0];
    if (best) inv.equipment[slot] = best.id;
  }
  if (inv.equipment.mainHand && ITEMS[inv.equipment.mainHand]!.twoHanded) delete inv.equipment.offHand;
  return inv;
}

interface Result { won: boolean; seconds: number; hp: number; left: number; potions: number }

function fight(team: Array<{ model: CharacterModel; ranks: LineRanks }>, level: number, kinds: MonsterKind[], seed: number): Result {
  const ids = team.map((_, i) => `p${i}`);
  const world = new ZoneWorld(
    physics, new ZoneState({ zoneId: "duels" }),
    { combat: (e) => { if (TRACE) console.log(world.time.toFixed(1), e.s, "->", e.t, e.a, e.k, e.v); }, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {} },
    kinds.map((kind, i) => ({ kind, x: AT.x + i * 1.6, z: AT.z, rotY: 0 })), seeded(seed * 7919 + level), { membersOf: () => ids },
  );
  // Den dygtige spiller går ud af alle varslede felter.
  world.monsterHeavyHit = () => {};
  const foes = [...world.monstersById.values()];
  const potion = Object.values(ITEMS).filter((i) => i.heal && !i.crafted && i.level <= level).sort((a, b) => b.heal! - a.heal!)[0]!;
  const players = team.map(({ model, ranks }, i) => {
    const far = model === "mage" || model === "priest";
    const at = { x: AT.x + (i - (team.length - 1) / 2) * 1.5, z: AT.z + (far ? 14 : 2.2) };
    const inv = geared(model, level, ranks);
    inv.bag[0] = { id: potion.id, n: 5 };
    const p = world.addPlayer(ids[i]!, {
      name: ids[i]!, model, level, xp: 0, inventory: inv, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES, [mainStat(model)]: attributePoints(level) }, spec: null, actionBar: null,
      skills: { ...emptySkills(), lines: { ranks, found: crossesOf(model) } },
    }, { ...at, y: terrainHeight(at.x, at.z), rotY: Math.PI });
    return { p, abilities: knownAbilities(model, level, null, { ranks, found: crossesOf(model) }).map((id) => ABILITIES[id]) };
  });
  // Også dem, der sover eller er fredelige, er med fra begyndelsen.
  for (const m of foes) m.engage(ids[0]!, 1);
  let t = 0, potions = 0;
  for (let i = 0; i < LIMIT / SIM_DT && foes.some((m) => m.alive) && players.some(({ p }) => !p.state.dead); i++) {
    world.tick();
    t += SIM_DT;
    for (const { p } of players) if (!p.state.dead && !p.cast) approach(p, foes.find((m) => m.alive));
    for (const { p, abilities } of players) {
      if (p.state.dead || i % 3 !== 0 || p.cast) continue;
      if (p.state.hp < p.state.maxHp * 0.45) {
        const at = p.inventory.bag.findIndex((s) => s?.id === potion.id);
        const before = p.inventory.count(potion.id);
        if (at >= 0) world.inventoryAction(p.id, { op: "use", i: at });
        if (p.inventory.count(potion.id) < before) potions++;
      }
      if (world.time >= p.gcdUntil) act(world, p, abilities, players.map((x) => x.p), foes);
    }
  }
  const result = {
    won: foes.every((m) => !m.alive), seconds: t, potions, hp: players.reduce((n, { p }) => n + p.state.hp / p.state.maxHp, 0) / players.length,
    left: foes.reduce((n, m) => n + (m.alive ? m.state.hp / m.state.maxHp : 0), 0) / foes.length,
  };
  world.dispose();
  return result;
}

/** Nærkæmperen løber efter den, der holder afstand, og alle går nærmere, når de ikke kan se eller nå fjenden. */
function approach(p: PlayerEntity, foe: ReturnType<ZoneWorld["monstersById"]["get"]>) {
  if (!foe) return;
  const a = p.body.state, b = foe.body.state, d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d <= (p.model === "mage" || p.model === "priest" ? 15 : 2.3)) return;
  const step = Math.min(d, 5 * SIM_DT) / d;
  const x = a.x + (b.x - a.x) * step, z = a.z + (b.z - a.z) * step;
  p.body.setPosition(x, physics.heightAt(x, z) + 0.05, z);
  p.body.applyState({ ...p.body.state, rotY: Math.atan2(b.x - x, b.z - z) });
  p.syncFromBody();
}

/** Én beslutning: hel, hold dig i live, gør dig stærkere, og slå så med det, der giver mest. */
function act(world: ZoneWorld, p: PlayerEntity, abilities: AbilityDef[], team: PlayerEntity[], foes: ReturnType<ZoneWorld["monstersById"]["get"]>[]) {
  const foe = foes.find((m) => m?.alive);
  if (!foe) return;
  const ready = (a: AbilityDef) => world.time >= (p.cooldowns.get(a.id) ?? 0);
  const use = (a: AbilityDef, target: string) => ready(a) && world.useAbility(p.id, a.id, target) === null;
  const hurt = team.filter((q) => !q.state.dead).sort((a, b) => a.state.hp / a.state.maxHp - b.state.hp / b.state.maxHp)[0] ?? p;
  const share = (q: PlayerEntity) => q.state.hp / q.state.maxHp;
  const wards = (a: AbilityDef) => a.apply?.some((x) => STATUSES[x.status].absorb);
  if (share(hurt) < 0.6) for (const a of abilities) {
    if ((a.kind === "heal" || wards(a)) && !a.apply?.every((x) => hurt.statuses.has(x.status)) && (a.target !== "self" || hurt === p) && a.target !== "enemy" && use(a, a.target === "ally" ? hurt.id : "")) return;
    if (a.kind === "heal" && !a.apply && (a.target !== "self" || hurt === p) && a.target !== "enemy" && use(a, a.target === "ally" ? hurt.id : "")) return;
  }
  if (team.length > 1 && p.model === "knight") for (const a of abilities) if (a.taunt && foe.state.target !== p.id && use(a, foe.id)) return;
  for (const a of abilities) if (a.kind === "buff" && !a.track && !a.taunt && !a.conjure && a.target !== "enemy" && a.apply && !a.apply.every((x) => p.statuses.has(x.status)) && (a.cooldown < 120 || foe.def.elite) && use(a, p.id)) return;
  const context = world.training.context(p, foe, p);
  const d = Math.hypot(p.body.state.x - foe.body.state.x, p.body.state.z - foe.body.state.z);
  const mana = p.character.resource === "mana", rage = p.character.resource === "rage";
  const score = (a: AbilityDef) => {
    let v = avg(a.power) * (a.finisher ? 0.5 + 0.5 * p.combo : 1);
    for (const x of a.apply ?? []) {
      const s = STATUSES[x.status];
      if (foe.statuses.has(x.status)) continue;
      if (s.tick) v += avg(a.statusPower) * (a.finisher ? p.combo : 1) * (s.duration / s.tick.every);
      if (s.taken && s.harmful) v += 20;
      if (s.venom || s.mark) v += 6;
      if (s.stun) v += 15;
    }
    v += (a.combo ?? 0) * 6 + (a.gain ?? 0) * 0.6;
    return rage ? v - a.cost * 0.6 : v / Math.max(1, a.cast ?? 0, mana ? castCost(a, p.model, p.state.level) / (p.state.maxResource / 25) : a.cost / 15);
  };
  const best = abilities
    .filter((a) => a.kind === "damage" && (a.target === "enemy" || a.target === "area") && a.move !== "back" && !a.apply?.some((x) => STATUSES[x.status].fear))
    .filter((a) => (a.target === "area" ? d <= (a.radius ?? 0) : d <= a.range && !(isRangedAbility(a) && d < MIN_RANGED_DISTANCE)) && ready(a) && openingMet(a.opening, context) && (!a.finisher || p.combo >= 4))
    .map((a) => ({ a, v: score(a) })).sort((x, y) => y.v - x.v);
  for (const { a } of best) if (use(a, foe.id)) return;
}

const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / xs.length;
const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);
const text = (rs: Result[]) => `${pct(mean(rs.map((r) => +r.won)))} vundet ${mean(rs.map((r) => r.seconds)).toFixed(0).padStart(4)} s, liv ${pct(mean(rs.map((r) => r.hp)))}, fjenden ${pct(mean(rs.map((r) => r.left)))}, drikke ${mean(rs.map((r) => r.potions)).toFixed(1)}`;
const setups = (model: CharacterModel, level: number) => presetsOf(model).map((s) => fitRanks(s.goal, level));
const quality = (rs: Result[]) => mean(rs.map((r) => +r.won * 10 + r.hp - r.left));

function best(model: CharacterModel, level: number, fights: MonsterKind[][]): Result[] {
  return setups(model, level)
    .map((ranks) => fights.flatMap((kinds) => Array.from({ length: SEEDS }, (_, s) => fight([{ model, ranks }], level, kinds, s + 1))))
    .sort((a, b) => quality(b) - quality(a))[0]!;
}

/** Almindelige, fjendtlige monstre på niveauet: op til tre slags. */
function ordinary(level: number): MonsterKind[] {
  const all = Object.values(MONSTERS).filter((m) => !m.elite && !m.rare && !m.traits?.neutral && !m.traits?.guard && !m.traits?.dormant && m.aggroRadius > 4 && m.xp > 20 * m.level && !m.kind.startsWith("gm"));
  let pool: typeof all = [];
  for (let slack = 0; pool.length < 3; slack++) pool = all.filter((m) => Math.abs(m.level - level) <= slack);
  pool.sort((a, b) => a.maxHp * mid(a) - b.maxHp * mid(b));
  return [...new Set([0.25, 0.5, 0.75].map((q) => pool[Math.floor((pool.length - 1) * q)]!.kind))];
}
const mid = (m: { damage: readonly [number, number]; attackInterval: number }) => avg(m.damage) / m.attackInterval;

const part = process.env.PART ?? "alene";
if (part === "alene") for (const level of LEVELS) {
  const one = ordinary(level), over = ordinary(level + 3);
  console.log(`\nniveau ${level} mod ${one.join(", ")} (+3: ${over.join(", ")})`);
  for (const m of MODELS) {
    console.log(`  ${m.padEnd(10)} én      ${text(best(m, level, one.map((k) => [k])))}`);
    console.log(`  ${"".padEnd(10)} to      ${text(best(m, level, one.map((k) => [k, k])))}`);
    console.log(`  ${"".padEnd(10)} tre     ${text(best(m, level, one.map((k) => [k, k, k])))}`);
    console.log(`  ${"".padEnd(10)} én, +3  ${text(best(m, level, over.map((k) => [k])))}`);
  }
}
const bosses = process.env.KIND ? list("KIND", "") : Object.values(MONSTERS).filter((m) => m.elite && !m.traits?.guard).sort((a, b) => a.level - b.level).map((m) => m.kind);
if (part === "boss") for (const kind of bosses) {
  const def = MONSTERS[kind]!;
  for (const diff of list("DIFF", "-2,0,3").map(Number)) {
    const level = Math.min(30, def.level + diff);
    console.log(`${def.name.padEnd(22)} niv ${def.level}, figur ${String(level).padStart(2)}: ${MODELS.map((m) => { const r = best(m, level, [[kind]]); return `${m.slice(0, 5)} ${pct(mean(r.map((x) => +x.won)))} (${mean(r.map((x) => x.seconds)).toFixed(0)} s, ${Math.round(mean(r.map((x) => (x.won ? x.hp : -x.left))) * 100)})`; }).join("  ")}`);
  }
}
// En flok af samme slags (KIND, COUNT) mod én på LEVELS.
if (part === "flok") for (const kind of bosses) for (const level of LEVELS) for (const m of MODELS) {
  console.log(`${Number(process.env.COUNT ?? 3)} ${kind} mod ${m.padEnd(10)} niv ${level}: ${text(best(m, level, [Array.from({ length: Number(process.env.COUNT ?? 3) }, () => kind)]))}`);
}
if (part === "gruppe") for (const kind of bosses) {
  const def = MONSTERS[kind]!;
  const teams: CharacterModel[][] = [["knight", "priest"], ["knight", "priest", "rogue"], ["knight", "priest", "rogue", "mage"], ["knight", "priest", "barbarian", "rogue", "mage"]];
  for (const team of teams) {
    const r = Array.from({ length: SEEDS }, (_, s) => fight(team.map((model) => ({ model, ranks: fitRanks((presetsOf(model).find((x) => x.goal.shield >= 20 || x.goal.life >= 20) ?? presetsOf(model)[0]!).goal, def.level) })), def.level, [kind], s + 1));
    console.log(`${def.name.padEnd(22)} niv ${def.level}, ${team.length} mand: ${text(r)}`);
  }
}
process.exit(0);

/**
 * Spawn-grupper: en figur "farmer" en spawn-række i en tidsramme (trækker, dræber, hviler, venter på nye monstre).
 * Måler hvor stor en del af tiden der gik med at vente på respawn, kampe og hvile, drab og erfaring pr. minut,
 * og om figuren overlever. Respawn-tiden kommer fra rækken (database), men kan overstyres.
 * Kør: pnpm --filter @onlinerpg/server spawns
 *   MINUTES=15  LEVELS=8,10  GEAR=none|uncommon|rare|epic  SEEDS=3  ROWS=start_nord,wastes_askevej  CLASSES=knight,mage
 *   RESPAWN=45 (sekunder, overstyrer alle rækker)  JITTER=0.3
 */
import {
  ABILITIES,
  ATTRIBUTE_IDS,
  CHARACTER_MODELS,
  CLASSES,
  ITEMS,
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZONES,
  ZonePhysics,
  ZoneState,
  attributePoints,
  emptyQuestLog,
  knownAbilities,
  loadRapier,
  starterInventory,
  type AbilityDef,
  type CharacterModel,
  spawnsIn,
  spawnCapacity,
  type SpawnRow,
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
/** Hvilke lejre der prøves, og hvilke zoner de ligger i. */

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


const MINUTES = Number(process.env.MINUTES ?? 15);

interface Farm {
  died: boolean;
  diedAt: number;
  kills: number;
  xp: number;
  fight: number;
  rest: number;
  wait: number;
  potions: number;
  /** Mindste og største antal monstre i rækken på samme tid (efter tilbagekomst). */
  peakAlive: number;
}

function farm(model: CharacterModel, level: number, row: SpawnRow, seed: number): Farm {
  const phys = physicsFor(row.zone);
  const random = seeded(seed * 7919 + level);
  let xp = 0;
  const world = new ZoneWorld(
    phys,
    new ZoneState({ zoneId: "farm" }),
    {
      combat: () => {}, xp: (_id: string, ev: { gained: number }) => { xp += ev.gained; }, announce: () => {}, inventory: () => {}, loot: () => {},
      received: () => {}, notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [row],
    random,
  );
  const mobs = () => [...world.monstersById.values()];
  const alive = () => mobs().filter((m) => m.alive);
  const melee = model === "knight" || model === "barbarian" || model === "rogue";
  const spawn = phys.zone.spawn;
  const first = [...alive()].sort((a, b) => Math.hypot(a.body.state.x - spawn.x, a.body.state.z - spawn.z) - Math.hypot(b.body.state.x - spawn.x, b.body.state.z - spawn.z))[0]!;
  const standOff = melee ? 2.2 : 13;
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

  const out: Farm = { died: false, diedAt: 0, kills: 0, xp: 0, fight: 0, rest: 0, wait: 0, potions: 0, peakAlive: 0 };
  const seen = new Set<string>();
  const total = (MINUTES * 60) / SIM_DT;
  for (let i = 0; i < total && !s.dead; i++) {
    world.tick();
    for (const m of mobs()) if (!m.alive && !seen.has(m.id)) { seen.add(m.id); out.kills++; }
    out.peakAlive = Math.max(out.peakAlive, alive().length);
    const live = alive();
    const engaged = live.filter((m) => m.ai === "chase");
    if (live.length === 0) { out.wait += SIM_DT; continue; }
    if (engaged.length === 0 && (s.hp < s.maxHp * 0.85 || s.resource < s.maxResource * 0.6) && !p.cast) { out.rest += SIM_DT; continue; }
    out.fight += SIM_DT;
    let potions = 0;
    if (i % 3 !== 0 || p.cast) continue;
    const use = (a: AbilityDef, target: string) => world.useAbility("p", a.id, target);
    if (s.hp < s.maxHp * 0.35 && world.potionCooldown("p") === 0) {
      const idx = p.inventory.bag.findIndex((b) => b && ITEMS[b.id]?.heal);
      if (idx >= 0) {
        world.inventoryAction("p", { op: "use", i: idx });
        out.potions++;
        continue;
      }
    }
    if (s.hp < s.maxHp * 0.45 && heals.some((h) => use(h, h.target === "ally" ? "p" : "") === null)) continue;
    if (buffs.some((b) => !b.apply!.every((x) => p.statuses.has(x.status)) && use(b, "") === null)) continue;
    if (p.gcdUntil > world.time) continue;
    void potions;
    const pool = engaged.length > 0 ? engaged : live;
    const target: MonsterEntity | undefined = pool.sort((a, b) => a.state.hp - b.state.hp)[0];
    if (!target) continue;
    if (melee) {
      const t0 = target.body.state;
      const here = p.body.state;
      if (Math.hypot(t0.x - here.x, t0.z - here.z) > 3.5) {
        const ex = t0.x + (here.x - t0.x) * 0.5;
        const ez = t0.z + (here.z - t0.z) * 0.5;
        p.body.setPosition(ex, phys.heightAt(ex, ez) + 0.05, ez);
      }
    }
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
  }
  out.died = s.dead;
  out.diedAt = s.dead ? world.time : 0;
  out.xp = xp;
  world.dispose();
  return out;
}

const levels = (process.env.LEVELS ?? "").split(",").filter(Boolean).map(Number);
const classes = (process.env.CLASSES?.split(",") ?? ["knight", "mage", "rogue"]) as CharacterModel[];
const only = process.env.ROWS?.split(",");
const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);

console.log(`udstyr: ${GEAR}, ${MINUTES} min pr. kørsel, ${SEEDS} kørsler pr. felt.`);
console.log("række                 pladser respawn  niv  klasse     overlever  drab/min  xp/min  kamp   hvile  venter  drik");
for (const zone of ["start", "crypt", "wastes", "castle_ground"] as ZoneId[]) {
  for (const base of spawnsIn(zone)) {
    if (only && !only.includes(base.id)) continue;
    const row: SpawnRow = { ...base };
    if (process.env.RESPAWN) row.respawn = Number(process.env.RESPAWN);
    if (process.env.JITTER) row.jitter = Number(process.env.JITTER);
    const top = Math.max(...row.members.map((m) => MONSTERS[m.kind].level));
    const lv = levels.length > 0 ? levels : [top + 1];
    for (const level of lv) {
      for (const model of classes) {
        const rs: Farm[] = [];
        for (let seed = 1; seed <= SEEDS; seed++) rs.push(farm(model, level, row, seed));
        const mean = (g: (o: Farm) => number) => rs.reduce((n, o) => n + g(o), 0) / rs.length;
        const alive = rs.filter((r) => !r.died).length / rs.length;
        const secs = MINUTES * 60;
        console.log(
          `${row.id.padEnd(21)} ${String(spawnCapacity(row)).padStart(7)} ${String(row.respawn ?? "egen").padStart(7)} ${String(level).padStart(4)}  ${model.padEnd(9)} ${pct(alive).padStart(9)} ${(mean((o) => o.kills) / MINUTES).toFixed(1).padStart(9)} ${(mean((o) => o.xp) / MINUTES).toFixed(0).padStart(7)} ${pct(mean((o) => o.fight) / secs)} ${pct(mean((o) => o.rest) / secs)} ${pct(mean((o) => o.wait) / secs)} ${mean((o) => o.potions).toFixed(1).padStart(5)}`,
        );
      }
    }
  }
}
process.exit(0);

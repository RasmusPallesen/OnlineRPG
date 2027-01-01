/**
 * Balance mellem Skyggens linjer (6.177): måler skaden i sekundet for de 22 måder, man kan bygge en Skygge på på
 * niveau 30 (30/21, 24/24/13 og 21/21/21). "Alene" vender fjenden sig mod en og slår; "gruppe" kæmper den mod en
 * ridder, og man står enten i ryggen på den eller på skudafstand, alt efter hvad der giver mest. Kør: pnpm --filter @onlinerpg/server lines [niveau]
 */
import {
  ABILITIES,
  CROSS_ABILITIES,
  LINES,
  MIN_RANGED_DISTANCE,
  LINE_IDS,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  emptySkills,
  fitRanks,
  isRangedAbility,
  knownAbilities,
  loadRapier,
  noRanks,
  openingMet,
  starterInventory,
  terrainHeight,
  type AbilityDef,
  type CombatEvent,
  type LineId,
  type LineRanks,
} from "@onlinerpg/shared";
import { ZoneWorld } from "../src/game/ZoneWorld";

ZoneWorld.rareSpawnChance = 0;
const physics = new ZonePhysics(await loadRapier());
const CAMP = { x: 0, z: 46 };
const SECONDS = 60;
const RUNS = Number(process.env.RUNS ?? 4);
const LEVEL = Number(process.argv[2] ?? 30);
/** Energi pr. sekund i kamp: det, der bestemmer, hvor ofte en Skygge kan slå. */
const ENERGY = 9;
const avg = (r: readonly [number, number] | undefined) => (r ? (r[0] + r[1]) / 2 : 0);

function simulate(ranks: LineRanks, group: boolean, far = false): { dps: number; used: Map<string, number> } {
  const events: CombatEvent[] = [];
  const world = new ZoneWorld(physics, new ZoneState({ zoneId: "balance" }), {
    combat: (e) => events.push(e),
    xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
    cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
  }, [{ kind: "skeleton_minion", x: CAMP.x, z: CAMP.z, rotY: 0 }]);
  const dummy = [...world.monstersById.values()][0]!;
  dummy.state.maxHp = dummy.state.hp = 1e9;
  const place = (dz: number) => ({ x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z + dz), z: CAMP.z + dz, rotY: dz > 0 ? Math.PI : 0 });
  const lines = { ranks, found: [...CROSS_ABILITIES] };
  const base = { level: LEVEL, xp: 0, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null };
  const p = world.addPlayer("p", { ...base, name: "p", model: "rogue", inventory: starterInventory("rogue"), skills: { ...emptySkills(), lines } }, place(group ? (far ? -10 : -2) : 2));
  p.inventory.equipment.mainHand = "dusk_dagger";
  p.inventory.equipment.offHand = "dusk_offhand_dagger";
  p.applyEquipment();
  const tank = group ? world.addPlayer("q", { ...base, name: "q", model: "knight", inventory: starterInventory("knight") }, place(2)) : null;

  const abilities = knownAbilities("rogue", LEVEL, null, lines).map((id) => ABILITIES[id]);
  const buffs = abilities.filter((a) => a.kind === "buff" && a.apply?.some((x) => STATUSES[x.status].dealt || STATUSES[x.status].haste));
  const left = (id: string) => (dummy.statuses.list().find((s) => s.id === id)?.until ?? 0) - world.time;
  // Skaden, en brug forventes at give lige nu, og hvad den koster af tid og energi.
  const score = (a: AbilityDef): number => {
    const venoms = dummy.statuses.venoms;
    const points = a.finisher ? p.combo : 1;
    let value = avg(a.power) * (a.finisher ? 0.5 + 0.5 * points : 1) * (1 + (a.perVenom ?? 0) * venoms);
    for (const x of a.apply ?? []) {
      const d = STATUSES[x.status];
      if (left(x.status) > 1.5) continue;
      if (d.tick) value += avg(a.statusPower) * (a.finisher ? points : 1) * (d.duration / d.tick.every);
      if (d.taken) value += 45 * (d.taken - 1) * (d.duration / 5);
      // En gift mere på målet er noget værd for den, der bygger på det.
      if (d.venom && abilities.some((k) => k.perVenom || k.opening?.some((o) => o.kind === "venom"))) value += 6;
    }
    if (a.burst) {
      const waiting = dummy.statuses.list().filter((s) => STATUSES[s.id].venom && STATUSES[s.id].tick).reduce((t, s) => t + (s.value / 3.5) * ((s.until - world.time) / 2), 0);
      value += waiting * (a.burst - 1);
    }
    value += (a.combo ?? 0) * 6;
    return value / Math.max(1, a.cast ?? 0, a.cost / ENERGY);
  };
  const used = new Map<string, number>();
  const use = (a: AbilityDef) => {
    const ok = world.useAbility("p", a.id, a.target === "enemy" ? dummy.id : "") === null;
    if (ok) used.set(a.id, (used.get(a.id) ?? 0) + 1);
    return ok;
  };
  const steps = Math.round(SECONDS / SIM_DT);
  for (let i = 0; i < steps; i++) {
    if (tank && i % 30 === 0) dummy.taunt("q", world.time + 5);
    world.tick();
    p.state.hp = p.state.maxHp;
    if (tank) tank.state.hp = tank.state.maxHp;
    if (i % 3 !== 0 || p.cast || world.time < p.gcdUntil) continue;
    if (buffs.some((b) => !p.statuses.has(b.apply![0]!.status) && world.time >= (p.cooldowns.get(b.id) ?? 0) && use(b))) continue;
    const refill = abilities.find((a) => a.id === "adrenaline");
    if (refill && p.state.resource < 35 && use(refill)) continue;
    const context = world.training.context(p, dummy);
    const [me, it] = [p.body.state, dummy.body.state];
    const d = Math.hypot(me.x - it.x, me.z - it.z);
    const reaches = (a: AbilityDef) => (a.target === "area" ? d <= (a.radius ?? 0) : d <= a.range && !(isRangedAbility(a) && d < MIN_RANGED_DISTANCE));
    const best = abilities
      .filter((a) => a.kind === "damage" && (a.target === "enemy" || a.target === "area") && (a.power[1] > 0 || a.apply))
      .filter((a) => world.time >= (p.cooldowns.get(a.id) ?? 0) && openingMet(a.opening, context) && (!a.finisher || p.combo >= 4) && a.id !== "kidney_shot")
      .filter(reaches)
      .map((a) => ({ a, v: score(a) }))
      .sort((x, y) => y.v - x.v)[0];
    // Spar op til den bedste i stedet for at bruge energien på noget ringere.
    if (best) use(best.a);
  }
  world.dispose();
  return { dps: events.filter((e) => e.s === "p" && e.k === "damage").reduce((t, e) => t + e.v, 0) / SECONDS, used };
}

/** De færdige opsætninger: mål for trinnene, som fitRanks fylder ud til niveauet. */
function setups(): LineRanks[] {
  const out: LineRanks[] = [];
  const make = (parts: Array<[LineId, number]>) => out.push(LEVEL === 30 ? { ...noRanks(), ...Object.fromEntries(parts) } : fitRanks({ ...noRanks(), ...Object.fromEntries(parts) }, LEVEL));
  for (const a of LINE_IDS) for (const b of LINE_IDS) if (a !== b) make([[a, 30], [b, 21]]);
  LINE_IDS.forEach((a, i) => LINE_IDS.slice(i + 1).forEach((b) => make([[a, 24], [b, 24], [LINE_IDS.find((c) => c !== a && c !== b)!, 13]])));
  for (const without of LINE_IDS) make(LINE_IDS.filter((id) => id !== without).map((id) => [id, 21]));
  // De gamle veje, som de var før linjerne: kun den ene linje.
  if (process.env.OLD) {
    out.length = 0;
    make([["gloom", 30]]);
    make([["marks", 30]]);
  }
  return out;
}

const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
const rows = setups().map((ranks) => {
  const runs = (group: boolean, far = false) => Array.from({ length: RUNS }, () => simulate(ranks, group, far));
  const dps = (r: Array<{ dps: number }>) => mean(r.map((x) => x.dps));
  const [alone, near, far] = [runs(false), runs(true), runs(true, true)];
  const group = dps(far) > dps(near) ? far : near;
  const top = [...group[0]!.used].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, n]) => `${id}×${n}`).join(" ");
  return { name: LINE_IDS.filter((id) => ranks[id]).sort((a, b) => ranks[b] - ranks[a]).map((id) => `${LINES[id].name} ${ranks[id]}`).join(" / "), alone: mean(alone.map((r) => r.dps)), group: mean(group.map((r) => r.dps)), top };
}).sort((a, b) => b.alone + b.group - a.alone - a.group);
const middle = mean(rows.map((r) => (r.alone + r.group) / 2));
console.log(`Niveau ${LEVEL}, ${RUNS} x ${SECONDS} s. Gennemsnit ${middle.toFixed(1)}`);
console.log("Opsætning                          alene  gruppe  forhold");
for (const r of rows) console.log(`${r.name.padEnd(34)} ${r.alone.toFixed(1).padStart(5)} ${r.group.toFixed(1).padStart(7)} ${(((r.alone + r.group) / 2 / middle - 1) * 100).toFixed(0).padStart(6)} %  ${process.env.VERBOSE ? r.top : ""}`);

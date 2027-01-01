/**
 * Balance mellem en klasses linjer (6.177, 6.187): måler skaden og helbredelsen i sekundet for de 22 måder, man kan
 * bygge en figur på (30/21, 24/24/13 og 21/21/21). "Alene" vender fjenden sig mod en og slår; "gruppe" kæmper den mod
 * en ridder, og man står enten i ryggen på den eller på afstand, alt efter hvad der giver mest. Helbredelsen måles på
 * en makker, der hele tiden er såret, og skjolde tæller med. Alle får lige meget kraft fra udstyret, så det kun er
 * linjerne, der måles. "Forhold" er
 * afstanden til det, rollen skal give: støttelinjer giver op til 35 % mindre skade. Kør: pnpm --filter @onlinerpg/server lines <klasse> [niveau]   (VERBOSE=1 viser evnerne)
 */
import {
  ABILITIES,
  CHARACTER_MODELS,
  LINES,
  MANA_REGEN_IN_COMBAT,
  MIN_RANGED_DISTANCE,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  castCost,
  crossesOf,
  emptyQuestLog,
  emptySkills,
  fitRanks,
  isRangedAbility,
  knownAbilities,
  linesOf,
  loadRapier,
  noRanks,
  openingMet,
  starterInventory,
  terrainHeight,
  type AbilityDef,
  type CharacterModel,
  type CombatEvent,
  type LineId,
  type LineRanks,
} from "@onlinerpg/shared";
import { ZoneWorld } from "../src/game/ZoneWorld";

ZoneWorld.rareSpawnChance = 0;
const physics = new ZonePhysics(await loadRapier());
const CAMP = { x: 0, z: 46 };
const SECONDS = 60;
const RUNS = Number(process.env.RUNS ?? 3);
const MODEL = (process.argv[2] ?? "rogue") as CharacterModel;
if (!CHARACTER_MODELS.includes(MODEL)) throw new Error(`Ukendt klasse: ${MODEL}. Vælg ${CHARACTER_MODELS.join(", ")}.`);
const LEVEL = Number(process.argv[3] ?? 30);
const OWN = linesOf(MODEL);
/** Kraft fra udstyret, som alle får. */
const GEAR_POWER = 40;
/** Energi pr. sekund i kamp: det, der bestemmer, hvor ofte man kan slå. */
const ENERGY_INCOME = 9;
const SUPPORT: readonly LineId[] = ["shield", "light", "stone", "tide", "life", "ward"];
const avg = (r: readonly [number, number] | undefined) => (r ? (r[0] + r[1]) / 2 : 0);

type Place = "front" | "back" | "far";

function simulate(ranks: LineRanks, place: Place, healing = false): { dps: number; hps: number; used: Map<string, number> } {
  const events: CombatEvent[] = [];
  const world = new ZoneWorld(physics, new ZoneState({ zoneId: "balance" }), {
    combat: (e) => events.push(e),
    xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
    cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
  }, [{ kind: "skeleton_minion", x: CAMP.x, z: CAMP.z, rotY: 0 }], Math.random, { membersOf: () => ["p", "q"] });
  const dummy = [...world.monstersById.values()][0]!;
  dummy.state.maxHp = dummy.state.hp = 1e9;
  const at = (dz: number) => ({ x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z + dz), z: CAMP.z + dz, rotY: dz > 0 ? Math.PI : 0 });
  const lines = { ranks, found: crossesOf(MODEL) };
  const base = { level: LEVEL, xp: 0, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null };
  const p = world.addPlayer("p", { ...base, name: "p", model: MODEL, inventory: starterInventory(MODEL), skills: { ...emptySkills(), lines } }, at({ front: 2, back: -2, far: -7 }[place]));
  const hands: Partial<Record<CharacterModel, [string, string?]>> = {
    rogue: ["dusk_dagger", "dusk_offhand_dagger"],
    knight: ranks.greatsword > Math.max(ranks.shield, ranks.sword) ? ["greatsword"] : ["worn_sword", "wooden_shield"],
    barbarian: ranks.twinaxe > ranks.greataxe ? ["hand_axe", "offhand_axe"] : ["worn_greataxe"],
  };
  const pick = hands[MODEL];
  if (pick) {
    p.inventory.equipment.mainHand = pick[0];
    if (pick[1]) p.inventory.equipment.offHand = pick[1];
    else delete p.inventory.equipment.offHand;
  }
  p.applyEquipment();
  p.stats = { ...p.stats, power: GEAR_POWER };
  const tank = place === "front" ? null : world.addPlayer("q", { ...base, name: "q", model: "knight", inventory: starterInventory("knight") }, at(2));

  const abilities = knownAbilities(MODEL, LEVEL, null, lines).map((id) => ABILITIES[id]);
  const buffs = abilities.filter((a) => a.kind === "buff" && (a.target === "self" || a.target === "area") && a.cooldown > 0 && a.apply?.some((x) => STATUSES[x.status].dealt || STATUSES[x.status].haste || STATUSES[x.status].spell));
  // Raseri kommer kun af at slå, så der kan man ikke vente på den bedste evne.
  const rage = p.character.resource === "rage";
  const mana = p.character.resource === "mana";
  // Mana: puljen skal række hele kampen sammen med det, der kommer igen.
  const income = mana ? p.state.maxResource * (1 / SECONDS + MANA_REGEN_IN_COMBAT) : ENERGY_INCOME;
  const cost = (a: AbilityDef) => castCost(a, MODEL, LEVEL);
  const left = (who: { statuses: typeof dummy.statuses }, id: string) => (who.statuses.list().find((s) => s.id === id)?.until ?? 0) - world.time;
  const wanted = new Set(abilities.flatMap((a) => (a.opening ?? []).flatMap((o) => (o.kind === "mark" ? [o.mark] : []))));
  const friend = tank ?? p;
  // Det, en brug forventes at give lige nu, og hvad den koster af tid og kraft.
  const score = (a: AbilityDef): number => {
    const venoms = dummy.statuses.venoms;
    const points = a.finisher ? p.combo : 1;
    let value = avg(a.power) * (a.finisher ? 0.5 + 0.5 * points : 1) * (1 + (a.perVenom ?? 0) * venoms);
    for (const x of a.apply ?? []) {
      const d = STATUSES[x.status];
      if (left(healing ? friend : dummy, x.status) > 1.5) continue;
      if (d.tick) value += avg(a.statusPower) * (a.finisher ? points : 1) * (d.duration / d.tick.every);
      if (d.absorb && healing) value += avg(a.statusPower);
      if (healing) continue;
      if (d.taken && d.harmful) value += 45 * (d.taken - 1) * (d.duration / 5);
      // Et mærke eller en gift mere på målet er noget værd for den, der bygger på det.
      if (d.venom && abilities.some((k) => k.perVenom || k.opening?.some((o) => o.kind === "venom"))) value += 6;
      if (d.mark && wanted.has(d.mark) && !dummy.statuses.marks.has(d.mark)) value += 10;
    }
    if (a.burst) {
      const waiting = dummy.statuses.list().filter((s) => STATUSES[s.id].venom && STATUSES[s.id].tick).reduce((t, s) => t + (s.value / 3.5) * ((s.until - world.time) / 2), 0);
      value += waiting * (a.burst - 1);
    }
    value += (a.combo ?? 0) * 6 + (a.gain ?? 0) * 0.6 + (a.refund ? 15 : 0);
    if (rage) return value - a.cost * 0.6;
    return value / Math.max(1, a.cast ?? 0, cost(a) / income);
  };
  const used = new Map<string, number>();
  let shields = 0;
  const use = (a: AbilityDef) => {
    const ok = world.useAbility("p", a.id, a.target === "ally" ? "q" : dummy.id) === null;
    if (ok) used.set(a.id, (used.get(a.id) ?? 0) + 1);
    // Et nyt skjold tæller som den helbredelse, det sparer.
    if (ok && healing && a.apply?.some((x) => STATUSES[x.status].absorb)) shields += avg(a.statusPower) && (friend.statuses.list().find((s) => s.id === a.apply!.find((x) => STATUSES[x.status].absorb)!.status)?.value ?? 0);
    return ok;
  };
  const steps = Math.round(SECONDS / SIM_DT);
  for (let i = 0; i < steps; i++) {
    if (tank && i % 30 === 0) dummy.taunt("q", world.time + 5);
    world.tick();
    p.state.hp = p.state.maxHp;
    if (tank) tank.state.hp = healing ? Math.round(tank.state.maxHp * 0.35) : tank.state.maxHp;
    if (healing && i % 30 === 0) for (const s of friend.statuses.list()) if (STATUSES[s.id].absorb) friend.statuses.remove(s.id);
    if (i % 3 !== 0 || p.cast || world.time < p.gcdUntil) continue;
    if (buffs.some((b) => !p.statuses.has(b.apply![0]!.status) && world.time >= (p.cooldowns.get(b.id) ?? 0) && use(b))) continue;
    const refill = abilities.find((a) => a.restore && a.target === "self" && a.cost === 0);
    if (refill && p.state.resource < p.state.maxResource * 0.35 && world.time >= (p.cooldowns.get(refill.id) ?? 0) && use(refill)) continue;
    const context = world.training.context(p, dummy, friend);
    const [me, it] = [p.body.state, dummy.body.state];
    const d = Math.hypot(me.x - it.x, me.z - it.z);
    const reaches = (a: AbilityDef) => (a.target === "area" ? d <= (a.radius ?? 0) : d <= a.range && !(isRangedAbility(a) && d < MIN_RANGED_DISTANCE));
    const best = abilities
      .filter((a) => (healing ? a.kind === "heal" || a.apply?.some((x) => STATUSES[x.status].absorb && x.to !== "self") : a.kind === "damage" && (a.power[1] > 0 || a.apply) && reaches(a)))
      .filter((a) => (!healing ? a.target === "enemy" || a.target === "area" : a.target === "ally" || a.target === "area"))
      // Det, der skræmmer, sover eller holder dukken fast på afstand, hører ikke til i en måling.
      .filter((a) => !a.apply?.some((x) => STATUSES[x.status].fear) && a.move !== "back")
      .filter((a) => world.time >= (p.cooldowns.get(a.id) ?? 0) && openingMet(a.opening, context) && (!rage || a.cost <= p.state.resource) && (!a.finisher || p.combo >= 4) && a.id !== "kidney_shot")
      .map((a) => ({ a, v: score(a) }))
      .sort((x, y) => y.v - x.v)[0];
    // Energi og mana spares op til den bedste i stedet for at gå til noget ringere.
    if (best) use(best.a);
  }
  world.dispose();
  const sum = (k: CombatEvent["k"], to?: string) => events.filter((e) => e.s === "p" && e.k === k && (!to || e.t === to)).reduce((t, e) => t + e.v, 0) / SECONDS;
  return { dps: sum("damage"), hps: sum("heal", friend.id) + shields / SECONDS, used };
}

/** De færdige opsætninger: mål for trinnene, som fitRanks fylder ud til niveauet. */
function setups(): LineRanks[] {
  const out: LineRanks[] = [];
  const make = (parts: Array<[LineId, number]>) => out.push(LEVEL === 30 ? { ...noRanks(), ...Object.fromEntries(parts) } : fitRanks({ ...noRanks(), ...Object.fromEntries(parts) }, LEVEL));
  for (const a of OWN) for (const b of OWN) if (a !== b) make([[a, 30], [b, 21]]);
  OWN.forEach((a, i) => OWN.slice(i + 1).forEach((b) => make([[a, 24], [b, 24], [OWN.find((c) => c !== a && c !== b)!, 13]])));
  for (const without of OWN) make(OWN.filter((id) => id !== without).map((id) => [id, 21]));
  // Kun én linje, som de gamle veje var.
  if (process.env.OLD) {
    out.length = 0;
    for (const a of OWN) make([[a, 30]]);
  }
  return out;
}

const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
const heals = MODEL === "priest" || MODEL === "knight" || MODEL === "mage";
const rows = setups().map((ranks) => {
  const runs = (place: Place, healing = false) => Array.from({ length: healing ? 1 : RUNS }, () => simulate(ranks, place, healing));
  const dps = (r: Array<{ dps: number }>) => mean(r.map((x) => x.dps));
  const [alone, near, far] = [runs("front"), runs("back"), runs("far")];
  const group = dps(far) > dps(near) ? far : near;
  const heal = heals ? runs("back", true) : null;
  const top = [...(process.env.VERBOSE === "heal" ? heal! : group)[0]!.used].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([id, n]) => `${id}×${n}`).join(" ");
  const all = OWN.reduce((t, id) => t + ranks[id], 0);
  return { support: OWN.filter((id) => SUPPORT.includes(id)).reduce((t, id) => t + ranks[id], 0) / all, name: OWN.filter((id) => ranks[id]).sort((a, b) => ranks[b] - ranks[a]).map((id) => `${LINES[id].name} ${ranks[id]}`).join(" / "), alone: dps(alone), group: dps(group), hps: heal ? heal[0]!.hps : 0, top };
}).sort((a, b) => b.alone + b.group - a.alone - a.group);
// Linjer, der holder, heler eller værner, giver mindre skade: op til 35 % mindre, når alle trin ligger dér.
const due = (r: { support: number }) => 1 - 0.35 * r.support;
const middle = mean(rows.map((r) => (r.alone + r.group) / 2 / due(r)));
console.log(`${MODEL}, niveau ${LEVEL}, ${RUNS} x ${SECONDS} s. Mål uden støttelinjer ${middle.toFixed(1)}`);
console.log("Opsætning                          alene  gruppe  forhold    heling");
for (const r of rows) console.log(`${r.name.padEnd(36)} ${r.alone.toFixed(1).padStart(5)} ${r.group.toFixed(1).padStart(7)} ${(((r.alone + r.group) / 2 / due(r) / middle - 1) * 100).toFixed(0).padStart(6)} %  ${heals ? r.hps.toFixed(0).padStart(6) : ""}  ${process.env.VERBOSE ? r.top : ""}`);
process.exit(0);

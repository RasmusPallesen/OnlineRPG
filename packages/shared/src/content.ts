import { isCharacterModel, type CharacterModel } from "./constants";
import type { MadeQuality } from "./crafting/made";
import { isMaterialId, sanitizePouch } from "./crafting/materials";
import { CRAFT_IDS, type CraftId } from "./crafting/progress";
import { MAX_LEVEL } from "./combat/stats";
import { STATUSES, isStatusId } from "./combat/statuses";
import { isMind, type SupportSpell } from "./combat/tactics";
import { MONSTERS, setMonsters, type MonsterDef, type MonsterKind, type HeavyAttack, MonsterPhase, type MonsterTraits } from "./combat/monsters";
import { DEFAULT_MONSTERS } from "./combat/monsterSeed";
import {
  DEFAULT_LOOT_TABLES,
  DEFAULT_MONSTER_GEAR,
  LOOT_TABLES,
  MONSTER_GEAR,
  type GearSlotRoll,
  type LootEntry,
  type LootTable,
} from "./items/loot";
import { GEAR_SLOTS, ITEMS, type GearSlot, type ItemDef, type ItemId } from "./items/items";
import { GENERATED_ITEMS, registerGeneratedItems, sanitizeGeneratedItems } from "./items/generatedItems";
import type { Equipment, ItemStack } from "./items/inventory";
import { DEFAULT_NPCS, NPCS, type NpcDef } from "./npc/npcs";
import { DEFAULT_QUESTS, QUESTS, type QuestDef, type QuestObjective, type QuestRewards } from "./npc/quests";
import { ZONES, ZONE_IDS, isZoneId, type ZoneId } from "./world/zones";
import { VAGABOND_SPAWNS, ZOMBIE_SPAWNS, campToSpawn, sanitizeTerritory, sanitizeWhen, type SpawnMember, type SpawnRow } from "./world/spawns";
import { SEASONS, type Season } from "./world/season";
import { PATROL_SPAWNS } from "./world/goblinPatrols";
import { RAVEN_SPAWNS } from "./world/ravenSpawns";
import { RAVEN_WILD_SPAWNS } from "./world/ravenWild";
import { WANDERER_SPAWNS, WILDLIFE_SPAWNS } from "./world/wildlife";
import { isFactionId, type FactionId } from "./factions";
import { PLACES, registerPlaces, sanitizePlaces, type GeneratedPlace } from "./places";
import { isHouseId, type HouseId } from "./houses";
import { DEFAULT_GATES, GATES, sanitizeGate, sanitizeRequirements, type GateDef, type Requirement } from "./progression";

/**
 * Spillets indhold: NPC'er, quests og bytte. Det ligger i databasen (hvor det
 * kan ændres uden at udgive en ny version), hentes af serveren ved start og
 * sendes til klienterne (undtagen bytte, som kun serveren kender).
 *
 * Alt der kommer fra databasen renses her, så en fejl i en række (en
 * genstand der ikke findes, en NPC der er slettet ...) fjerner kun den række
 * og giver en advarsel i stedet for at vælte spillet.
 */

export interface LootRow extends LootTable {
  kind: MonsterKind;
}

export interface GearRow extends GearSlotRoll {
  kind: MonsterKind;
}

export interface GameContent {
  monsters: MonsterDef[];
  npcs: NpcDef[];
  quests: QuestDef[];
  gates: GateDef[];
  loot: LootRow[];
  gear: GearRow[];
  spawns: SpawnRow[];
}

/** Indholdet som det står i databasen, før det er renset. */
export type RawContent = { [K in keyof GameContent]: unknown[] };

/** Det klienten skal bruge (bytte er kun på serveren, så det ikke kan læses ud). */
export interface ClientContent {
  monsters: MonsterDef[];
  npcs: NpcDef[];
  quests: QuestDef[];
  gates: GateDef[];
  /** Genstande skabt af spilmesteren (resten af genstandene er i koden). */
  items?: ItemDef[];
  /** Steder skabt af spilmesteren. */
  places?: GeneratedPlace[];
}

/** Indholdet som det er skrevet i koden; lægges i databasen første gang. */
export function defaultContent(): GameContent {
  // Gennem JSON: kopier, som ikke deles med standarddataene (alt er rene JSON-data).
  return JSON.parse(JSON.stringify({
    monsters: [...DEFAULT_MONSTERS],
    npcs: [...DEFAULT_NPCS],
    quests: [...DEFAULT_QUESTS],
    gates: [...DEFAULT_GATES],
    loot: Object.entries(DEFAULT_LOOT_TABLES).map(([kind, t]) => ({ kind: kind as MonsterKind, ...t })),
    gear: Object.entries(DEFAULT_MONSTER_GEAR).flatMap(([kind, rolls]) =>
      rolls.map((r) => ({ kind: kind as MonsterKind, ...r })),
    ),
    spawns: [...ZONE_IDS.flatMap((zone) => ZONES[zone].camps.map((camp) => campToSpawn(zone, camp))), ...VAGABOND_SPAWNS, ...ZOMBIE_SPAWNS, ...WILDLIFE_SPAWNS, ...WANDERER_SPAWNS, ...RAVEN_SPAWNS, ...RAVEN_WILD_SPAWNS, ...PATROL_SPAWNS],
  })) as GameContent;
}

/**
 * Spawn-rækkerne, der er i brug nu (udskiftes på stedet, se applyContent). Starter som lejrene i koden,
 * så en zone har monstre, også før databasen er læst.
 */
export const SPAWNS: Record<string, SpawnRow> = Object.fromEntries(defaultContent().spawns.map((r) => [r.id, r]));

/** De aktive rækker i en zone. */
export const spawnsIn = (zone: ZoneId): SpawnRow[] => Object.values(SPAWNS).filter((r) => r.zone === zone && r.enabled);

// --- Rensning ---

/** Id'er på de monstre, der findes i det indhold, der renses (bytte, udstyr, quests og spawns må kun pege på dem). */
type KnownMonsters = ReadonlySet<string>;

type Warn = (message: string) => void;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const ID_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

const text = (v: unknown, max: number, min = 1): string | null =>
  typeof v === "string" && v.trim().length >= min && v.length <= max ? v : null;
const int = (v: unknown, min: number, max: number): number | null =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null;
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
const pair = (v: unknown, min: number, max: number): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const a = int(v[0], min, max);
  const b = int(v[1], min, max);
  return a !== null && b !== null && a <= b ? [a, b] : null;
};
const itemExists = (id: unknown): id is ItemId => typeof id === "string" && Object.hasOwn(ITEMS, id);

function sanitizeEquipment(raw: unknown, label: string, warn: Warn): Equipment {
  const equipment: Equipment = {};
  if (!isObj(raw)) return equipment;
  for (const slot of GEAR_SLOTS) {
    const id = raw[slot];
    if (id === undefined || id === null || id === "") continue;
    if (itemExists(id) && ITEMS[id]!.slot === slot) equipment[slot] = id;
    else warn(`${label}: "${String(id)}" kan ikke sidde i ${slot}.`);
  }
  return equipment;
}

const PROJECTILES = ["bolt", "shadow", "frost", "holy"] as const;
const FILE_ID = /^[a-z][a-z0-9_]{0,39}$/;
const ANIMATION = /^[A-Za-z0-9][A-Za-z0-9_]{0,59}$/;

function sanitizeMonster(raw: unknown, warn: Warn): MonsterDef | null {
  if (!isObj(raw)) return null;
  const kind = typeof raw.kind === "string" && ID_PATTERN.test(raw.kind) ? raw.kind : null;
  if (!kind) return warn(`Monster med ugyldigt id "${String(raw.kind)}" er sprunget over.`), null;
  const label = `Monster ${kind}`;
  const name = text(raw.name, 40);
  const level = int(raw.level, 1, 100);
  const maxHp = int(raw.maxHp, 1, 10_000_000);
  const damage = pair(raw.damage, 0, 1_000_000);
  const attackRange = num(raw.attackRange, 0.5, 80);
  const attackInterval = num(raw.attackInterval, 0.2, 120);
  const aggroRadius = num(raw.aggroRadius, 0, 200);
  const xp = int(raw.xp, 0, 100_000_000);
  const attackAnimation = typeof raw.attackAnimation === "string" && ANIMATION.test(raw.attackAnimation) ? raw.attackAnimation : null;
  const faction = isFactionId(raw.faction) ? raw.faction : null;
  if (!name || level === null || maxHp === null || !damage || attackRange === null || attackInterval === null ||
      aggroRadius === null || xp === null || !attackAnimation || !faction) {
    return warn(`${label} er sprunget over: navn, niveau, liv, skade, afstande, xp, animation eller fraktion er ugyldig.`), null;
  }
  const def: MonsterDef = { kind, name, faction, level, maxHp, damage, attackRange, attackInterval, aggroRadius, xp, attackAnimation };
  const optional = (value: unknown) => value !== undefined && value !== null;
  if (optional(raw.projectile)) {
    const projectile = PROJECTILES.find((p) => p === raw.projectile);
    if (!projectile) return warn(`${label} er sprunget over: projektilet "${String(raw.projectile)}" findes ikke.`), null;
    def.projectile = projectile;
  }
  if (optional(raw.model)) {
    if (typeof raw.model !== "string" || !FILE_ID.test(raw.model)) return warn(`${label} er sprunget over: modellen er ugyldig.`), null;
    def.model = raw.model;
  }
  const extras: Array<[keyof MonsterDef, number | null]> = [];
  if (optional(raw.socialRadius)) extras.push(["socialRadius", num(raw.socialRadius, 0, 200)]);
  if (optional(raw.scale)) extras.push(["scale", num(raw.scale, 0.2, 10)]);
  if (optional(raw.dropBoost)) extras.push(["dropBoost", num(raw.dropBoost, 0, 1000)]);
  if (optional(raw.respawn)) extras.push(["respawn", int(raw.respawn, 1, 86_400)]);
  if (optional(raw.rareChance)) extras.push(["rareChance", num(raw.rareChance, 0, 1)]);
  if (optional(raw.roam)) extras.push(["roam", num(raw.roam, 0, 60)]);
  if (optional(raw.speed)) extras.push(["speed", num(raw.speed, 0.2, 1)]);
  if (optional(raw.leech)) extras.push(["leech", num(raw.leech, 0, 1)]);
  for (const [key, value] of extras) {
    if (value === null) return warn(`${label} er sprunget over: ${key} er ugyldig.`), null;
    (def as unknown as Record<string, unknown>)[key] = value;
  }
  if (raw.elite === true) def.elite = true;
  if (raw.rare === true) def.rare = true;
  if (optional(raw.rareVariant)) {
    if (typeof raw.rareVariant !== "string" || !ID_PATTERN.test(raw.rareVariant) || raw.rareVariant === kind) {
      return warn(`${label} er sprunget over: den sjældne variant er ugyldig.`), null;
    }
    def.rareVariant = raw.rareVariant;
  }
  if (optional(raw.onHit)) {
    const h = raw.onHit;
    const chance = isObj(h) ? num(h.chance, 0, 1) : null;
    const duration = isObj(h) && optional(h.duration) ? num(h.duration, 1, 120) : undefined;
    const value = isObj(h) && optional(h.value) ? num(h.value, 0, 500) : undefined;
    if (!isObj(h) || !isStatusId(h.status) || chance === null || duration === null || value === null) {
      return warn(`${label} er sprunget over: onHit er ugyldig.`), null;
    }
    def.onHit = { status: h.status, chance, ...(duration !== undefined ? { duration } : {}), ...(value !== undefined ? { value } : {}) };
  }
  if (optional(raw.classes)) {
    if (!Array.isArray(raw.classes) || raw.classes.length === 0 || !raw.classes.every(isCharacterModel)) {
      return warn(`${label} er sprunget over: klasserne er ugyldige.`), null;
    }
    def.classes = [...new Set(raw.classes as CharacterModel[])];
  }
  if (optional(raw.models)) {
    const ok = Array.isArray(raw.models) && raw.models.length > 0 && raw.models.length <= 8;
    if (!ok || !(raw.models as unknown[]).every((m) => typeof m === "string" && FILE_ID.test(m))) {
      return warn(`${label} er sprunget over: modellerne er ugyldige.`), null;
    }
    def.models = [...new Set(raw.models as string[])];
  }
  if (optional(raw.traits)) {
    const traits = sanitizeTraits(raw.traits);
    if (!traits) return warn(`${label} er sprunget over: de særlige evner (traits) er ugyldige.`), null;
    def.traits = traits;
  }
  return def;
}

/** En formular for gruppen (SupportSpell); null, hvis noget er ugyldigt. */
function sanitizeSpell(r: unknown): SupportSpell | null {
  if (!isObj(r)) return null;
  const name = text(r.name, 40);
  const [cast, cooldown, range] = [num(r.cast, 1, 8), num(r.cooldown, 5, 600), num(r.range, 2, 40)];
  if (!name || cast === null || cooldown === null || range === null) return null;
  if (r.kind !== "heal" && r.kind !== "buff" && r.kind !== "ward" && r.kind !== "control") return null;
  const spell: SupportSpell = { name, kind: r.kind, cast, cooldown, range };
  if (r.kind === "heal") {
    const heal = num(r.heal, 0.01, 1);
    return heal === null ? null : { ...spell, heal };
  }
  const duration = isObj(r.status) ? num(r.status.duration, 0.5, 120) : null;
  if (!isObj(r.status) || !isStatusId(r.status.id) || duration === null) return null;
  // Støtte er til gavn for vennerne, og kontrol er til skade for spilleren (men aldrig rædsel, som spillere ikke kan få).
  const def = STATUSES[r.status.id];
  if (def.harmful !== (r.kind === "control") || def.fear || def.tick || def.absorb || def.thorns) return null;
  spell.status = { id: r.status.id, duration };
  if (r.kind === "buff") {
    const radius = num(r.radius, 2, 40);
    if (radius === null) return null;
    spell.radius = radius;
  }
  return spell;
}

/** Monstrets særlige evner (MonsterTraits); null, hvis noget er ugyldigt. */
function sanitizeTraits(raw: unknown): MonsterTraits | null {
  if (!isObj(raw)) return null;
  const has = (v: unknown) => v !== undefined && v !== null;
  const traits: MonsterTraits = {};
  if (has(raw.dormant)) {
    const d = raw.dormant;
    const radius = isObj(d) ? num(d.radius, 0.5, 60) : null;
    const say = isObj(d) && has(d.say) ? text(d.say, 200) : undefined;
    if (radius === null || say === null) return null;
    traits.dormant = { radius, ...(say ? { say } : {}) };
  }
  if (has(raw.pull)) {
    const p = raw.pull;
    const range = isObj(p) ? num(p.range, 5, 40) : null;
    const cooldown = isObj(p) ? num(p.cooldown, 3, 600) : null;
    if (range === null || cooldown === null) return null;
    traits.pull = { range, cooldown };
  }
  if (has(raw.phases)) {
    if (!Array.isArray(raw.phases) || raw.phases.length === 0 || raw.phases.length > 6) return null;
    const phases: MonsterPhase[] = [];
    for (const r of raw.phases as unknown[]) {
      if (!isObj(r)) return null;
      const at = num(r.at, 0.01, 1);
      if (at === null) return null;
      const phase: MonsterPhase = { at };
      if (has(r.say)) {
        const say = text(r.say, 200);
        if (!say) return null;
        phase.say = say;
      }
      if (has(r.wake)) {
        const wake = num(r.wake, 1, 80);
        if (wake === null) return null;
        phase.wake = wake;
      }
      if (has(r.summon)) {
        const m = r.summon;
        const count = isObj(m) ? int(m.count, 1, 12) : null;
        if (!isObj(m) || typeof m.kind !== "string" || !ID_PATTERN.test(m.kind) || count === null) return null;
        phase.summon = { kind: m.kind, count };
      }
      if (has(r.vanish)) {
        const vanish = num(r.vanish, 1, 120);
        if (vanish === null) return null;
        phase.vanish = vanish;
      }
      if (has(r.self)) {
        if (!isStatusId(r.self)) return null;
        phase.self = r.self;
        if (has(r.selfSeconds)) {
          const seconds = num(r.selfSeconds, 1, 3600);
          if (seconds === null) return null;
          phase.selfSeconds = seconds;
        }
      }
      if (has(r.aura)) {
        const a = r.aura;
        const radius = isObj(a) ? num(a.radius, 1, 40) : null;
        const value = isObj(a) ? num(a.value, 0, 5000) : null;
        if (!isObj(a) || !isStatusId(a.status) || radius === null || value === null) return null;
        phase.aura = { radius, status: a.status, value };
      }
      phases.push(phase);
    }
    // Faserne kommer i rækkefølge fra fuldt liv og nedefter.
    traits.phases = phases.sort((a, b) => b.at - a.at);
  }
  if (has(raw.heavy)) {
    if (!Array.isArray(raw.heavy) || raw.heavy.length === 0 || raw.heavy.length > 6) return null;
    const heavy: HeavyAttack[] = [];
    for (const r of raw.heavy as unknown[]) {
      if (!isObj(r)) return null;
      const name = text(r.name, 40);
      const [radius, angle, windup, cooldown, damage] = [num(r.radius, 1.5, 30), num(r.angle, 20, 360), num(r.windup, 1, 8), num(r.cooldown, 3, 600), num(r.damage, 0.1, 10)];
      if (!name || radius === null || angle === null || windup === null || cooldown === null || damage === null) return null;
      if (typeof r.animation !== "string" || !/^\w{1,60}$/.test(r.animation)) return null;
      const attack: HeavyAttack = { name, radius, angle, windup, cooldown, damage, animation: r.animation };
      if (has(r.below)) {
        const below = num(r.below, 0.01, 1);
        if (below === null) return null;
        attack.below = below;
      }
      if (has(r.width)) {
        const width = num(r.width, 1, 12);
        if (width === null) return null;
        attack.width = width;
      }
      if (r.charge === true) {
        // Et stormløb følger en bane.
        if (!attack.width) return null;
        attack.charge = true;
      }
      if (has(r.from)) {
        const from = num(r.from, 0, radius);
        if (from === null) return null;
        attack.from = from;
      }
      if (has(r.status)) {
        const duration = isObj(r.status) ? num(r.status.duration, 0.5, 60) : null;
        if (!isObj(r.status) || !isStatusId(r.status.id) || duration === null) return null;
        attack.status = { id: r.status.id, duration };
      }
      heavy.push(attack);
    }
    traits.heavy = heavy;
  }
  if (has(raw.mind)) {
    if (!isMind(raw.mind)) return null;
    traits.mind = raw.mind;
  }
  if (has(raw.support)) {
    if (!Array.isArray(raw.support) || raw.support.length === 0 || raw.support.length > 5) return null;
    const spells = (raw.support as unknown[]).map(sanitizeSpell);
    if (spells.some((s) => !s)) return null;
    traits.support = spells as SupportSpell[];
  }
  if (has(raw.poise)) {
    const p = raw.poise;
    const share = isObj(p) ? num(p.share, 0.05, 1) : null;
    const seconds = isObj(p) ? num(p.seconds, 1, 20) : null;
    if (share === null || seconds === null) return null;
    traits.poise = { share, seconds };
  }
  if (has(raw.skittish)) {
    const s = raw.skittish;
    const radius = isObj(s) ? num(s.radius, 2, 60) : null;
    if (radius === null) return null;
    traits.skittish = { radius, ...(isObj(s) && s.bold === true ? { bold: true } : {}) };
  }
  if (has(raw.territorial)) {
    const t = raw.territorial;
    const radius = isObj(t) ? num(t.radius, 3, 40) : null;
    const say = isObj(t) ? text(t.say, 60) : null;
    if (radius === null || !say) return null;
    traits.territorial = { radius, say };
  }
  if (has(raw.turns)) {
    const t = raw.turns;
    const at = isObj(t) ? num(t.at, 0.05, 0.95) : null;
    const say = isObj(t) && Array.isArray(t.say) && t.say.length > 0 && t.say.length <= 12 ? (t.say as unknown[]).map((l) => text(l, 120)) : null;
    if (!isObj(t) || at === null || !say || say.some((l) => !l) || typeof t.into !== "string" || !ID_PATTERN.test(t.into)) return null;
    traits.turns = { at, into: t.into, say: say as string[], ...(t.moon === true && { moon: true }) };
  }
  if (raw.dances === true) traits.dances = true;
  if (has(raw.hunts)) {
    if (!Array.isArray(raw.hunts) || raw.hunts.length > 12 || !(raw.hunts as unknown[]).every((k) => typeof k === "string" && ID_PATTERN.test(k))) return null;
    traits.hunts = [...(raw.hunts as string[])];
  }
  if (has(raw.chatter)) {
    if (!Array.isArray(raw.chatter) || raw.chatter.length === 0 || raw.chatter.length > 30) return null;
    const lines = (raw.chatter as unknown[]).map((l) => (isObj(l) ? { say: text(l.say, 200), season: l.season } : null));
    if (lines.some((l) => !l?.say || (has(l.season) && !SEASONS.includes(l.season as Season)))) return null;
    traits.chatter = lines.map((l) => ({ say: l!.say!, ...(has(l!.season) ? { season: l!.season as Season } : {}) }));
  }
  if (raw.nightOnly === true) traits.nightOnly = true;
  if (raw.guard === true) traits.guard = true;
  if (raw.neutral === true) traits.neutral = true;
  // En vagt går selv til angreb; det gør en neutral ikke.
  if (traits.guard && traits.neutral) return null;
  return Object.keys(traits).length > 0 ? traits : null;
}

function sanitizeNpc(raw: unknown, warn: Warn): NpcDef | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === "string" && ID_PATTERN.test(raw.id) ? raw.id : null;
  if (!id) return warn(`NPC med ugyldigt id "${String(raw.id)}" er sprunget over.`), null;
  const label = `NPC ${id}`;
  const zoneId = raw.zone === undefined || raw.zone === null ? "start" : raw.zone;
  if (!isZoneId(zoneId)) return warn(`${label} er sprunget over: zonen "${String(raw.zone)}" findes ikke.`), null;
  const limit = ZONES[zoneId].size / 2;
  const name = text(raw.name, 24);
  const title = text(raw.title, 40);
  const greeting = text(raw.greeting, 600);
  const x = num(raw.x, -limit, limit);
  const z = num(raw.z, -limit, limit);
  const rotY = num(raw.rotY, -100, 100);
  if (!name || !title || !greeting || x === null || z === null || rotY === null || !isCharacterModel(raw.model)) {
    return warn(`${label} er sprunget over: navn, titel, hilsen, model eller placering er ugyldig.`), null;
  }
  const npc: NpcDef = {
    id,
    name,
    title,
    model: raw.model,
    equipment: sanitizeEquipment(raw.equipment, label, warn),
    x,
    z,
    rotY,
    greeting,
  };
  if (zoneId !== "start") npc.zone = zoneId;
  if (raw.faction !== undefined && raw.faction !== null) {
    if (!isFactionId(raw.faction)) return warn(`${label} er sprunget over: fraktionen er ukendt.`), null;
    npc.faction = raw.faction;
  }
  if (Array.isArray(raw.shop)) {
    npc.shop = raw.shop.filter((item): item is ItemId => {
      const ok = itemExists(item);
      if (!ok) warn(`${label}: varen "${String(item)}" findes ikke og er fjernet.`);
      return ok;
    });
  }
  if (Array.isArray(raw.shopLocked)) {
    const locked: Array<{ item: ItemId; requires: Requirement[] }> = [];
    for (const entry of raw.shopLocked) {
      const requires = isObj(entry) ? sanitizeRequirements(entry.requires) : null;
      if (isObj(entry) && itemExists(entry.item) && requires) locked.push({ item: entry.item, requires });
      else warn(`${label}: en låst vare er ugyldig og er fjernet.`);
    }
    if (locked.length > 0) npc.shopLocked = locked;
  }
  if (typeof raw.priceFactor === "number" && Number.isFinite(raw.priceFactor) && raw.priceFactor !== 1) npc.priceFactor = Math.min(2, Math.max(0.5, raw.priceFactor));
  if (raw.trainer === true) npc.trainer = true;
  if (raw.bank === true) npc.bank = true;
  if (raw.requires !== undefined && raw.requires !== null) {
    const requires = sanitizeRequirements(raw.requires);
    if (!requires) return warn(`${label} er sprunget over: et krav er ugyldigt.`), null;
    if (requires.length > 0) npc.requires = requires;
  }
  if (typeof raw.guard === "string" && raw.guard) npc.guard = raw.guard;
  return npc;
}

function sanitizeStacks(raw: unknown): ItemStack[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return null;
  const stacks: ItemStack[] = [];
  for (const s of raw) {
    if (!isObj(s) || !itemExists(s.id)) return null;
    const n = int(s.n, 1, ITEMS[s.id]!.stack);
    if (n === null) return null;
    stacks.push({ id: s.id, n });
  }
  return stacks;
}

function sanitizeObjective(raw: unknown, monsters: KnownMonsters, npcs: ReadonlySet<string> = new Set()): QuestObjective | null {
  if (!isObj(raw)) return null;
  const count = int(raw.count, 1, 999);
  if (count === null) return null;
  if (raw.type === "kill" && typeof raw.monster === "string" && monsters.has(raw.monster)) {
    return { type: "kill", monster: raw.monster as MonsterKind, count };
  }
  if (raw.type === "collect" && itemExists(raw.item)) return { type: "collect", item: raw.item, count };
  if (raw.type === "material" && isMaterialId(raw.material)) return { type: "material", material: raw.material, count };
  if (raw.type === "craft" && CRAFT_IDS.includes(raw.craft as CraftId) && typeof raw.label === "string") {
    return {
      type: "craft", craft: raw.craft as CraftId, label: raw.label.slice(0, 80), count,
      ...(typeof raw.recipe === "string" ? { recipe: raw.recipe.slice(0, 40) } : {}),
      ...(int(raw.level, 1, 30) !== null ? { level: raw.level as number } : {}),
      ...(int(raw.quality, 0, 3) !== null ? { quality: raw.quality as MadeQuality } : {}),
    };
  }
  if (raw.type === "talk" && typeof raw.npc === "string" && npcs.has(raw.npc) && typeof raw.text === "string") {
    return { type: "talk", npc: raw.npc, text: raw.text.slice(0, 400), count: 1 };
  }
  if (raw.type === "visit" && isZoneId(raw.zone) && typeof raw.x === "number" && typeof raw.z === "number" && typeof raw.radius === "number" && Number.isFinite(raw.x + raw.z + raw.radius)) {
    const limit = ZONES[raw.zone].size / 2;
    if (Math.abs(raw.x) <= limit && Math.abs(raw.z) <= limit) {
      return { type: "visit", zone: raw.zone, x: raw.x, z: raw.z, radius: Math.min(30, Math.max(2, raw.radius)), label: typeof raw.label === "string" ? raw.label.slice(0, 80) : "", ...(typeof raw.found === "string" && raw.found ? { found: raw.found.slice(0, 400) } : {}), count: 1 };
    }
  }
  return null;
}

function sanitizeRewards(raw: unknown, label: string, warn: Warn): QuestRewards | null {
  if (!isObj(raw)) return null;
  const xp = int(raw.xp, 0, 1_000_000);
  const gold = int(raw.gold, 0, 1_000_000);
  const items = sanitizeStacks(raw.items);
  if (xp === null || gold === null || !items) return null;
  const rewards: QuestRewards = { xp, gold };
  if (items.length > 0) rewards.items = items;
  const materials = sanitizePouch(raw.materials);
  if (Object.keys(materials).length > 0) rewards.materials = materials;
  if (Array.isArray(raw.choose)) {
    const choose = [...new Set(raw.choose.filter((id): id is ItemId => itemExists(id)))].slice(0, 4);
    if (choose.length !== raw.choose.length) warn(`${label}: nogle valgmuligheder var ugyldige og er fjernet.`);
    if (choose.length >= 2) rewards.choose = choose;
    else if (choose.length === 1) rewards.items = [...(rewards.items ?? []), { id: choose[0]!, n: 1 }];
  }
  if (isObj(raw.classItem)) {
    const classItem: Partial<Record<CharacterModel, ItemId>> = {};
    for (const [model, id] of Object.entries(raw.classItem)) {
      if (isCharacterModel(model) && itemExists(id)) classItem[model] = id;
      else warn(`${label}: klasse-belønningen for "${model}" er ugyldig og er fjernet.`);
    }
    if (Object.keys(classItem).length > 0) rewards.classItem = classItem;
  }
  if (isObj(raw.factions)) {
    const factions: Partial<Record<FactionId, number>> = {};
    for (const [id, v] of Object.entries(raw.factions)) {
      if (isFactionId(id) && typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= 2000) factions[id] = v;
      else warn(`${label}: anseelsen for "${id}" er ugyldig og er fjernet.`);
    }
    if (Object.keys(factions).length > 0) rewards.factions = factions;
  }
  if (isObj(raw.houses)) {
    const houses: Partial<Record<HouseId, number>> = {};
    for (const [id, v] of Object.entries(raw.houses)) {
      if (isHouseId(id) && typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= 2000) houses[id] = v;
      else warn(`${label}: omdømmet hos "${id}" er ugyldigt og er fjernet.`);
    }
    if (Object.keys(houses).length > 0) rewards.houses = houses;
  }
  return rewards;
}

function sanitizeQuest(raw: unknown, npcs: ReadonlySet<string>, accepted: ReadonlySet<string>, monsters: KnownMonsters, warn: Warn): QuestDef | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === "string" && ID_PATTERN.test(raw.id) ? raw.id : null;
  if (!id) return warn(`Quest med ugyldigt id "${String(raw.id)}" er sprunget over.`), null;
  const skip = (why: string) => (warn(`Quest ${id} er sprunget over: ${why}.`), null);
  const name = text(raw.name, 60);
  const offer = text(raw.offer, 1200);
  const progress = text(raw.progress, 600);
  const complete = text(raw.complete, 1200);
  const summary = text(raw.summary, 400);
  if (!name || !offer || !progress || !complete || !summary) return skip("et navn eller en tekst mangler eller er for lang");
  if (typeof raw.giver !== "string" || !npcs.has(raw.giver)) return skip(`NPC'en "${String(raw.giver)}" findes ikke`);
  const level = int(raw.level, 1, MAX_LEVEL);
  if (level === null) return skip("niveauet er ugyldigt");
  let requires: string | undefined;
  if (raw.requires !== undefined && raw.requires !== null) {
    if (typeof raw.requires !== "string" || !accepted.has(raw.requires)) {
      return skip(`den kræver "${String(raw.requires)}", som ikke står før den`);
    }
    requires = raw.requires;
  }
  if (!Array.isArray(raw.objectives) || raw.objectives.length === 0 || raw.objectives.length > 8) {
    return skip("målene mangler");
  }
  const objectives: QuestObjective[] = [];
  for (const o of raw.objectives) {
    const parsed = sanitizeObjective(o, monsters, npcs);
    if (!parsed) return skip("et mål er ugyldigt (ukendt monster eller genstand, eller forkert antal)");
    objectives.push(parsed);
  }
  let requirements: Requirement[] = [];
  if (raw.requirements !== undefined && raw.requirements !== null) {
    const parsed = sanitizeRequirements(raw.requirements, accepted);
    if (!parsed) return skip("et krav er ugyldigt (eller peger på en quest, der ikke står før den)");
    requirements = parsed;
  }
  const rewards = sanitizeRewards(raw.rewards, `Quest ${id}`, warn);
  if (!rewards) return skip("belønningen er ugyldig");
  const quest: QuestDef = { id, name, giver: raw.giver, level, offer, progress, complete, summary, objectives, rewards };
  if (requires) quest.requires = requires;
  if (requirements.length > 0) quest.requirements = requirements;
  return quest;
}

function sanitizeLoot(raw: unknown, monsters: KnownMonsters, warn: Warn): LootRow | null {
  if (!isObj(raw)) return null;
  if (typeof raw.kind !== "string" || !monsters.has(raw.kind)) {
    return warn(`Bytte for ukendt monster "${String(raw.kind)}" er sprunget over.`), null;
  }
  const kind = raw.kind as MonsterKind;
  const gold = pair(raw.gold, 0, 1_000_000);
  if (!gold || !Array.isArray(raw.entries)) return warn(`Bytte for ${kind} er sprunget over: guld eller liste er ugyldig.`), null;
  const entries: LootEntry[] = [];
  for (const e of raw.entries) {
    const chance = isObj(e) ? num(e.chance, 0, 1) : null;
    const items = isObj(e) && Array.isArray(e.items) ? e.items.filter(itemExists) : [];
    if (!isObj(e) || chance === null || items.length === 0) {
      warn(`Bytte for ${kind}: en linje er ugyldig og er sprunget over.`);
      continue;
    }
    const entry: LootEntry = { items, chance };
    if (e.requires !== undefined && e.requires !== null) {
      const requires = sanitizeRequirements(e.requires);
      if (!requires) {
        warn(`Bytte for ${kind}: et krav er ugyldigt, linjen er sprunget over.`);
        continue;
      }
      if (requires.length > 0) entry.requires = requires;
    }
    if (e.count !== undefined && e.count !== null) {
      const count = pair(e.count, 1, 99);
      if (!count) {
        warn(`Bytte for ${kind}: antallet er ugyldigt, linjen er sprunget over.`);
        continue;
      }
      entry.count = count;
    }
    entries.push(entry);
  }
  return { kind, gold, entries };
}

const SPAWN_ID = /^[\p{L}][\p{L}\p{N}_]{0,39}$/u;

function sanitizeSpawn(raw: unknown, monsters: KnownMonsters, warn: Warn): SpawnRow | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === "string" && SPAWN_ID.test(raw.id) ? raw.id : null;
  if (!id) return warn(`Spawn-række med ugyldigt id "${String(raw.id)}" er sprunget over.`), null;
  const label = `Spawn ${id}`;
  if (!isZoneId(raw.zone)) return warn(`${label} er sprunget over: zonen "${String(raw.zone)}" findes ikke.`), null;
  const zone = raw.zone;
  const limit = ZONES[zone].size / 2;
  const x = num(raw.x, -limit, limit);
  const z = num(raw.z, -limit, limit);
  const radius = num(raw.radius, 0, 60);
  const mode = raw.mode === "random" ? "random" : raw.mode === "fixed" ? "fixed" : null;
  const jitter = raw.jitter === undefined || raw.jitter === null ? 0 : num(raw.jitter, 0, 0.9);
  const respawn = raw.respawn === undefined || raw.respawn === null ? undefined : int(raw.respawn, 1, 86_400);
  if (x === null || z === null || radius === null || !mode || jitter === null || respawn === null) {
    return warn(`${label} er sprunget over: placering, radius, tilstand, jitter eller tid er ugyldig.`), null;
  }
  const members: SpawnMember[] = [];
  for (const m of Array.isArray(raw.members) ? raw.members : []) {
    const count = isObj(m) ? int(m.count, 1, 40) : null;
    if (isObj(m) && typeof m.kind === "string" && monsters.has(m.kind) && count !== null) {
      members.push({ kind: m.kind as MonsterKind, count });
    } else warn(`${label}: et medlem er ugyldigt og er fjernet.`);
  }
  if (members.length === 0) return warn(`${label} er sprunget over: ingen gyldige monstre.`), null;
  const max = mode === "random" ? int(raw.max, 1, 40) : members.reduce((n, m) => n + m.count, 0);
  if (max === null) return warn(`${label} er sprunget over: max er ugyldig.`), null;
  const row: SpawnRow = { id, zone, x, z, radius, mode, members, max, jitter, enabled: raw.enabled !== false };
  if (respawn !== undefined) row.respawn = respawn;
  if (raw.when !== undefined && raw.when !== null) {
    const when = sanitizeWhen(raw.when);
    if (!when) return warn(`${label} er sprunget over: tiden (when) er ugyldig.`), null;
    row.when = when;
  }
  if (raw.territory !== undefined && raw.territory !== null) {
    const territory = sanitizeTerritory(raw.territory);
    if (!territory) return warn(`${label} er sprunget over: reviret (territory) er ugyldigt.`), null;
    row.territory = territory;
  }
  return row;
}

function sanitizeGear(raw: unknown, monsters: KnownMonsters, warn: Warn): GearRow | null {
  if (!isObj(raw)) return null;
  if (typeof raw.kind !== "string" || !monsters.has(raw.kind)) {
    return warn(`Udstyr for ukendt monster "${String(raw.kind)}" er sprunget over.`), null;
  }
  const kind = raw.kind as MonsterKind;
  const slot = GEAR_SLOTS.find((s) => s === raw.slot);
  const chance = num(raw.chance, 0, 1);
  if (!slot || chance === null || !Array.isArray(raw.items)) {
    return warn(`Udstyr for ${kind} er sprunget over: plads, chance eller liste er ugyldig.`), null;
  }
  const items: Array<readonly [ItemId, number]> = [];
  for (const entry of raw.items) {
    const id = Array.isArray(entry) ? entry[0] : undefined;
    const weight = Array.isArray(entry) ? num(entry[1], 0.0001, 1_000_000) : null;
    if (itemExists(id) && ITEMS[id]!.slot === slot && weight !== null) items.push([id, weight]);
    else warn(`Udstyr for ${kind} (${slot}): "${String(id)}" er ugyldig og er fjernet.`);
  }
  if (items.length === 0) return warn(`Udstyr for ${kind} (${slot}) har ingen gyldige genstande.`), null;
  return { kind, slot, chance, items };
}

/** Renser indhold fra databasen. Ugyldige rækker udelades, og hver giver en advarsel. */
export function sanitizeContent(raw: RawContent): { content: GameContent; warnings: string[] } {
  const warnings: string[] = [];
  const warn: Warn = (m) => warnings.push(m);

  const monsters: MonsterDef[] = [];
  for (const r of raw.monsters) {
    const monster = sanitizeMonster(r, warn);
    if (monster && !monsters.some((m) => m.kind === monster.kind)) monsters.push(monster);
  }
  // En sjælden variant skal findes (og kan ikke selv have en); ellers fjernes koblingen.
  const monsterIds = new Set(monsters.map((m) => m.kind));
  for (const m of monsters) {
    if (m.rareVariant && (!monsterIds.has(m.rareVariant) || monsters.find((v) => v.kind === m.rareVariant)?.rareVariant)) {
      warn(`Monster ${m.kind}: den sjældne variant "${m.rareVariant}" findes ikke (eller har selv en), og er fjernet.`);
      delete m.rareVariant;
      delete m.rareChance;
    }
  }

  const npcs: NpcDef[] = [];
  for (const r of raw.npcs) {
    const npc = sanitizeNpc(r, warn);
    if (!npc || npcs.some((n) => n.id === npc.id)) continue;
    // En vagt er den samme for alle spillere, så den kan ikke være skjult for nogle af dem.
    if (npc.guard && (!monsters.some((m) => m.kind === npc.guard && m.traits?.guard) || npc.requires)) {
      warn(`NPC ${npc.id}: vagttypen "${npc.guard}" findes ikke (eller NPC'en har krav), så den står der uden at kunne kæmpe.`);
      delete npc.guard;
    }
    npcs.push(npc);
  }
  const npcIds = new Set(npcs.map((n) => n.id));

  // En quest kan kun kræve en, der står før den, så der aldrig opstår løkker.
  const quests: QuestDef[] = [];
  const questIds = new Set<string>();
  for (const r of raw.quests) {
    const quest = sanitizeQuest(r, npcIds, questIds, monsterIds, warn);
    if (quest && !questIds.has(quest.id)) {
      quests.push(quest);
      questIds.add(quest.id);
    }
  }

  const gates: GateDef[] = [];
  for (const r of raw.gates) {
    const gate = sanitizeGate(r, warn);
    if (gate && !gates.some((g) => g.id === gate.id)) gates.push(gate);
  }

  const loot = raw.loot.map((r) => sanitizeLoot(r, monsterIds, warn)).filter((r): r is LootRow => !!r);
  const gear = raw.gear.map((r) => sanitizeGear(r, monsterIds, warn)).filter((r): r is GearRow => !!r);
  const spawns: SpawnRow[] = [];
  for (const r of raw.spawns) {
    const row = sanitizeSpawn(r, monsterIds, warn);
    if (row && !spawns.some((s) => s.id === row.id)) spawns.push(row);
  }
  return { content: { monsters, npcs, quests, gates, loot, gear, spawns }, warnings };
}

// --- Brug ---

function replace<T>(target: Record<string, T>, source: Record<string, T>) {
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, source);
}

const byId = <T extends { id: string }>(list: readonly T[]) => Object.fromEntries(list.map((x) => [x.id, x]));

/** Gør indholdet til det, spillet bruger (udskifter MONSTERS, NPCS, QUESTS, LOOT_TABLES og MONSTER_GEAR på stedet). */
export function applyContent(content: GameContent) {
  setMonsters(content.monsters);
  replace(NPCS, byId(content.npcs));
  replace(QUESTS, byId(content.quests));
  replace(GATES, byId(content.gates));
  replace(
    LOOT_TABLES,
    Object.fromEntries(content.loot.map((r) => [r.kind, { gold: r.gold, entries: r.entries }])),
  );
  const slotOrder = (s: GearSlot) => GEAR_SLOTS.indexOf(s);
  const gear: Record<string, GearSlotRoll[]> = {};
  for (const r of [...content.gear].sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot))) {
    (gear[r.kind] ??= []).push({ slot: r.slot, chance: r.chance, items: r.items });
  }
  replace(MONSTER_GEAR, gear);
  replace(SPAWNS, byId(content.spawns));
}

/** Indholdet, som det er i brug lige nu (til at tjekke nyt indhold mod det eksisterende). */
export function currentContent(): GameContent {
  const slotOrder = (s: GearSlot) => GEAR_SLOTS.indexOf(s);
  return {
    monsters: Object.values(MONSTERS).map((m) => ({ ...m })),
    npcs: Object.values(NPCS),
    quests: Object.values(QUESTS),
    gates: Object.values(GATES),
    loot: Object.entries(LOOT_TABLES).map(([kind, t]) => ({ kind, gold: t.gold, entries: t.entries })),
    gear: Object.entries(MONSTER_GEAR).flatMap(([kind, rolls]) => rolls.map((r) => ({ kind, ...r }))).sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot)),
    spawns: Object.values(SPAWNS),
  };
}

/** Det klienten skal have af indholdet. */
export function clientContent(): ClientContent {
  return {
    monsters: Object.values(MONSTERS),
    npcs: Object.values(NPCS),
    quests: Object.values(QUESTS),
    gates: Object.values(GATES),
    items: [...GENERATED_ITEMS],
    places: Object.values(PLACES),
  };
}

/** Klientens udgave af applyContent: tager imod det serveren sendte (og renser det, som alt andet udefra). */
export function applyClientContent(raw: unknown) {
  const r = isObj(raw) ? raw : {};
  // Genstandene først: quests og andet kan henvise til dem.
  if (Array.isArray(r.items)) registerGeneratedItems(sanitizeGeneratedItems(r.items));
  const { content } = sanitizeContent({
    monsters: Array.isArray(r.monsters) ? r.monsters : [],
    npcs: Array.isArray(r.npcs) ? r.npcs : [],
    quests: Array.isArray(r.quests) ? r.quests : [],
    gates: Array.isArray(r.gates) ? r.gates : [],
    loot: [],
    gear: [],
    spawns: [],
  });
  setMonsters(content.monsters);
  replace(NPCS, byId(content.npcs));
  replace(QUESTS, byId(content.quests));
  replace(GATES, byId(content.gates));
  replace(PLACES, {});
  registerPlaces(sanitizePlaces(r.places));
}


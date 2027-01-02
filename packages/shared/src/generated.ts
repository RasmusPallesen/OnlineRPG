/**
 * Indhold skabt af spilmesteren (AI'en). Svaret fra AI'en er kun et forslag: alt her renses og holdes
 * inden for faste rammer (budgetter for styrke, loot og belønninger), og det der ikke passer, fjernes.
 * AI'en vælger ikke tal frit: et monster bygges ud fra et eksisterende (skabelonen) og et niveau,
 * og en genstand ud fra en eksisterende (basen) og et niveau og en sjældenhed.
 */
import { MONSTERS, addMonsters, type MonsterDef } from "./combat/monsters";
import { currentContent, sanitizeContent, SPAWNS, type GearRow, type LootRow } from "./content";
import { isWeatherId, type WeatherId } from "./world/weather";
import { EVENT_MAX_BONUS, EVENT_MAX_MINUTES, EVENT_MAX_WAVE, EVENT_MIN_MINUTES, type WorldEvent } from "./events";
import { STANDING_FACTIONS, isFactionId, type FactionId } from "./factions";
import { HOUSE_IDS, isHouseId, type HouseId } from "./houses";
import { parseArcUpdates, parseNotes, type ArcUpdate, type WorldNote } from "./story";
import { registerGeneratedItems, sanitizeGeneratedItems } from "./items/generatedItems";
import { ITEMS, GEAR_SLOTS, MAX_STACK, type GearSlot, type ItemDef, type ItemStats, type Rarity } from "./items/items";
import { MONSTER_GEAR, LOOT_TABLES, type LootEntry } from "./items/loot";
import { NPCS, type NpcDef } from "./npc/npcs";
import { PLACES, PLACE_KINDS, isPlaceKind, registerPlaces, type GeneratedPlace } from "./places";
import { GM_MAX_TWEAKS, applyTweaks, buildTweaks, type Tweak } from "./tweaks";
import { isCharacterModel, type CharacterModel } from "./constants";
import { QUESTS, type QuestDef, type QuestObjective } from "./npc/quests";
import type { SpawnRow } from "./world/spawns";
import { isZoneId, type ZoneId } from "./world/zones";

export interface GeneratedContent {
  items: ItemDef[];
  monsters: MonsterDef[];
  loot: LootRow[];
  gear: GearRow[];
  quests: QuestDef[];
  spawns: SpawnRow[];
  /** Nye NPC'er (spilmesterens). Kan mangle i gamle rækker. */
  npcs: NpcDef[];
  /** Nye steder (spilmesterens). Kan mangle i gamle rækker. */
  places: GeneratedPlace[];
}

export const emptyGenerated = (): GeneratedContent => ({ items: [], monsters: [], loot: [], gear: [], quests: [], spawns: [], npcs: [], places: [] });

/** Et sæt ændringer fra ét kald til spilmesteren. */
export interface GmBatch {
  /** Rygter og nyheder (vises for alle og i verdensdagbogen). */
  news: string[];
  relations: Array<{ a: HouseId; b: HouseId; delta: number }>;
  content: GeneratedContent;
  /** Spilmesterens nye huskeliste. Udeladt = den gamle beholdes; en liste (også tom) erstatter den. */
  notes?: WorldNote[];
  /** Fortællebuer, der startes eller føres videre (se story.ts). */
  arcs?: ArcUpdate[];
  /** Hvad spilmesteren forventer at gøre i de næste 1-3 kald (til G-skærmen og til den selv i næste kald). */
  forecast?: string;
  /** Niveautrinnene, kaldet var til, fx "valley:5" (serveren vælger dem, se gmFocus.ts). */
  focus?: string[];
  /** Sat, når kaldet er fortrudt fra G-skærmen (indholdet er så taget ud igen). */
  undone?: boolean;
  /** Begivenheder med varighed (højst GM_MAX_EVENTS pr. kald). */
  events?: WorldEvent[];
  /** Justeringer af det, der allerede findes (se tweaks.ts). */
  tweaks?: Tweak[];
  /** Nyt vejr (holder så mange minutter, før naturen tager over igen). */
  weather?: { id: WeatherId; minutes: number };
}

// --- Rammer ---

export const GM_MAX_LEVEL = 25;
/**
 * Over dette niveau vokser det skabte langsommere (6.172). Formlerne nedenfor passer til niveau 1-14; ført videre til 25
 * gav de genstande med dobbelt så meget som det bedste håndlavede, og et skelet på niveau 1 blev tre gange så sejt som plateauets fjender.
 */
const LATE_LEVEL = 14;
export const GM_MAX_NEWS = 3;
export const GM_MAX_RELATIONS = 3;
export const GM_MAX_RELATION_STEP = 10;
export const GM_MAX_ITEMS = 5;
/** Hvor meget højere end questens niveau en belønningsgenstand må være. */
export const GM_REWARD_LEVEL_SLACK = 3;
export const GM_MAX_QUEST_FACTION = 150;
/** Højeste antal quests i en tråd (kæde af `after`). */
export const GM_MAX_CHAIN = 6;
export const GM_MAX_RELICS = 2;
export const GM_MAX_OBJECTIVES = 3;
export const GM_MAX_MONSTERS = 2;
export const GM_MAX_QUESTS = 2;
export const GM_MAX_EVENTS = 1;
/** Hvor længe spilmesterens vejr holder (minutter), før naturen tager over igen. */
export const GM_WEATHER_MIN_MINUTES = 5;
export const GM_WEATHER_MAX_MINUTES = 60;
export const GM_MAX_PLACES = 2;
export const GM_MAX_NPCS = 2;
/** Højst så mange skabte steder og NPC'er i alt i en session. */
export const GM_TOTAL_PLACES = 12;
export const GM_TOTAL_NPCS = 10;
export const GM_NPC_SHOP_MAX = 6;
/** Fraktioner et skabt monster kan høre til (de, der hører til et hus). */
export const GM_FACTIONS: readonly FactionId[] = ["kryptens_dode", "askefyrstens_horde", "fredlose", "fraktionslos"];
/** Vagttypen en skabt NPC kæmper som, hvis spilmesteren gør den til vagt (6.146). */
const GM_GUARDS: Partial<Record<string, string>> = { lindevang: "lindevang_guard", floddal: "floddal_guard", hedevogterne: "heath_guard" };

const RARITY_BUDGET: Record<Rarity, number> = { common: 1, uncommon: 1.25, rare: 1.7, epic: 2.4 };
const STAT_WEIGHT: Record<keyof ItemStats, number> = { power: 1, armor: 1, health: 0.15, str: 1.5, res: 1.5, agi: 1.5, int: 1.5, wis: 1.5, cha: 1.5 };
const STAT_KEYS = Object.keys(STAT_WEIGHT) as Array<keyof ItemStats>;
/** Chance for at et stykke udstyr falder fra et skabt monster, efter sjældenhed. */
const LOOT_CHANCE_CAP: Record<Rarity, number> = { common: 0.8, uncommon: 0.3, rare: 0.1, epic: 0.03 };

/** Hvor mange "point" en genstand af niveauet og sjældenheden må have i alt. */
export const itemBudget = (level: number, rarity: Rarity) => (4 + 2.2 * Math.min(level, LATE_LEVEL) + 0.5 * Math.max(0, level - LATE_LEVEL)) * RARITY_BUDGET[rarity];

/**
 * En skabelons værdi ført til et andet niveau. Over LATE_LEVEL holdes den inden for `ceiling` x (1 + niveau)^exp, som svarer til
 * de stærkeste almindelige håndlavede fjender; den falder dog aldrig under det, skabelonen allerede havde.
 */
function scaleTemplate(value: number, from: number, to: number, exp: number, ceiling: number): number {
  const at = (level: number) => value * ((1 + level) / (1 + from)) ** exp;
  const start = Math.max(from, LATE_LEVEL);
  return to <= start ? at(to) : Math.min(at(to), Math.max(at(start), ceiling * (1 + to) ** exp));
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const int = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback);
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
/** Fjerner kontroltegn og afkorter. */
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const slug = (v: unknown): string | null => (typeof v === "string" && /^[a-z][a-z0-9_]{1,23}$/.test(v) ? v : null);

/**
 * Bygger et gyldigt sæt ændringer ud fra AI'ens svar. Genstandene registreres som en del af tjekket
 * (bytte og quests kan henvise til dem). `session` bliver en del af alle nye id'er.
 */
export function buildGmBatch(raw: unknown, session: number): { batch: GmBatch; warnings: string[] } {
  const warnings: string[] = [];
  const warn = (m: string) => warnings.push(m);
  const r = obj(raw) ?? {};
  const batch: GmBatch = { news: [], relations: [], content: emptyGenerated() };
  const prefix = `gm${session}_`;

  for (const n of arr(r.news, GM_MAX_NEWS)) {
    const t = text(n, 200);
    if (t) batch.news.push(t);
  }

  if (Array.isArray(r.notes)) {
    batch.notes = parseNotes(r.notes);
  }

  const w = obj(r.weather);
  if (w && isWeatherId(w.id)) batch.weather = { id: w.id, minutes: int(w.minutes, GM_WEATHER_MIN_MINUTES, GM_WEATHER_MAX_MINUTES, 20) };
  else if (r.weather !== undefined) warn("Vejret er sprunget over (ukendt vejrtype).");

  const forecast = text(r.forecast, 300);
  if (forecast) batch.forecast = forecast;

  if (Array.isArray(r.arcs)) {
    const arcs = parseArcUpdates(r.arcs, warn);
    if (arcs.length) batch.arcs = arcs;
  }

  for (const x of arr(r.relations, GM_MAX_RELATIONS)) {
    const o = obj(x);
    if (!o || !isHouseId(o.a) || !isHouseId(o.b) || o.a === o.b) {
      warn("En forholdsændring er sprunget over (ukendt eller ens huse).");
      continue;
    }
    const delta = int(o.delta, -GM_MAX_RELATION_STEP, GM_MAX_RELATION_STEP, 0);
    if (delta !== 0) batch.relations.push({ a: o.a, b: o.b, delta });
  }

  // Sted: et nyt sted fra dette kald, et skabt sted eller en lejr (spawn-række). Stederne bruges som anker for resten.
  const batchPlaces = new Map<string, GeneratedPlace>();
  const anchorOf = (near: unknown): { zone: ZoneId; x: number; z: number; radius: number } | null => {
    if (typeof near !== "string") return null;
    const bp = batchPlaces.get(near);
    if (bp) return { zone: bp.zone, x: bp.x, z: bp.z, radius: 2 };
    const gp = PLACES[near];
    if (gp) return { zone: gp.zone, x: gp.x, z: gp.z, radius: 2 };
    const sp = SPAWNS[near];
    return sp && sp.enabled && isZoneId(sp.zone) ? { zone: sp.zone, x: sp.x, z: sp.z, radius: sp.radius } : null;
  };
  const existingPlaces = Object.keys(PLACES).filter((id) => id.startsWith(prefix)).length;
  const allPlaces = () => [...Object.values(PLACES), ...batchPlaces.values()];
  for (const x of arr(r.places, GM_MAX_PLACES)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const base = o ? anchorOf(o.near) : null;
    if (!o || !key || !base) {
      warn(`Et sted er sprunget over: ugyldig nøgle eller sted ("${String(o?.near)}").`);
      continue;
    }
    if (existingPlaces + batchPlaces.size >= GM_TOTAL_PLACES) {
      warn("Et sted er sprunget over: der er allerede skabt så mange, som en session tillader.");
      break;
    }
    const angle = ((existingPlaces + batchPlaces.size + 1) * 2.1) % (Math.PI * 2);
    const px = Math.round((base.x + Math.cos(angle) * (base.radius + 10)) * 10) / 10;
    const pz = Math.round((base.z + Math.sin(angle) * (base.radius + 10)) * 10) / 10;
    if (allPlaces().some((p) => p.zone === base.zone && Math.hypot(p.x - px, p.z - pz) < 8)) {
      warn(`Stedet "${key}" er sprunget over: der er allerede et sted tæt på.`);
      continue;
    }
    batchPlaces.set(key, {
      id: `${prefix}p_${key}`,
      name: text(o.name, 40) || key,
      description: text(o.description, 200),
      kind: isPlaceKind(o.kind) ? o.kind : "ruin",
      zone: base.zone,
      x: px,
      z: pz,
    });
  }
  batch.content.places = [...batchPlaces.values()];

  // --- Genstande ---
  const keyToItem = new Map<string, string>();
  const itemId = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    const own = keyToItem.get(v);
    if (own) return own;
    return ITEMS[v] && ITEMS[v]!.kind === "equipment" || ITEMS[v]?.kind === "consumable" || ITEMS[v]?.kind === "junk" ? v : null;
  };
  let epics = 0;
  for (const x of arr(r.items, GM_MAX_ITEMS)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const base = o && typeof o.base === "string" ? ITEMS[o.base] : undefined;
    if (!o || !key || !base || base.kind !== "equipment" || !base.slot) {
      warn(`En genstand er sprunget over: ugyldig nøgle eller base "${String(o?.base)}".`);
      continue;
    }
    let rarity = (["uncommon", "rare", "epic"] as const).find((s) => s === o.rarity) ?? "uncommon";
    if (rarity === "epic" && ++epics > 1) rarity = "rare";
    const level = int(o.level, 1, GM_MAX_LEVEL, base.level);
    const budget = itemBudget(level, rarity);
    const wanted: Partial<ItemStats> = {};
    const stats = obj(o.stats) ?? {};
    for (const k of STAT_KEYS) {
      const v = stats[k];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) wanted[k] = Math.round(Math.min(v, 500));
    }
    let weight = STAT_KEYS.reduce((sum, k) => sum + (wanted[k] ?? 0) * STAT_WEIGHT[k], 0);
    if (weight === 0) {
      // Ingen brugbare værdier: giv grundens egne, så genstanden ikke er tom.
      for (const k of STAT_KEYS) if (base.stats?.[k]) wanted[k] = base.stats[k];
      weight = STAT_KEYS.reduce((sum, k) => sum + (wanted[k] ?? 0) * STAT_WEIGHT[k], 0) || 1;
    }
    if (weight > budget) {
      const f = budget / weight;
      warn(`Genstanden "${key}" var over budgettet (${weight.toFixed(1)} > ${budget.toFixed(1)}) og er skaleret ned.`);
      for (const k of STAT_KEYS) if (wanted[k]) wanted[k] = Math.max(1, Math.floor(wanted[k]! * f));
    }
    const id = prefix + key;
    keyToItem.set(key, id);
    batch.content.items.push({
      id,
      name: text(o.name, 40) || key,
      description: text(o.description, 160) || undefined,
      rarity,
      kind: "equipment",
      slot: base.slot,
      ...(base.twoHanded ? { twoHanded: true } : {}),
      ...(base.classes ? { classes: base.classes } : {}),
      ...(base.armorType ? { armorType: base.armorType } : {}),
      ...(base.suits ? { suits: base.suits } : {}),
      level,
      stats: wanted,
      ...(base.visual ? { visual: base.visual } : {}),
      stack: 1,
      value: Math.max(1, Math.round(budget * 1.2)),
    });
  }
  // Relikvier: genstande til at samle (kan lægges i skabte monstres bytte og bruges i quests).
  for (const x of arr(r.relics, GM_MAX_RELICS)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const icon = o?.icon === "crystal" ? "crystal" : "bone";
    if (!o || !key || !text(o.name, 40)) {
      warn("En relikvie er sprunget over: ugyldig nøgle eller navn.");
      continue;
    }
    const id = `${prefix}r_${key}`;
    keyToItem.set(key, id);
    batch.content.items.push({
      id,
      name: text(o.name, 40),
      description: text(o.description, 160) || undefined,
      rarity: "common",
      kind: "junk",
      level: 1,
      icon,
      stack: MAX_STACK,
      value: 1,
    });
  }
  // Fælles tjek (felter, format) og registrering, så bytte og quests kan bruge genstandene.
  batch.content.items = sanitizeGeneratedItems(batch.content.items);
  registerGeneratedItems(batch.content.items);

  // --- Monstre ---
  const keyToMonster = new Map<string, string>();
  const monsterKind = (v: unknown): string | null => (typeof v === "string" ? (keyToMonster.get(v) ?? (MONSTERS[v] ? v : null)) : null);
  for (const x of arr(r.monsters, GM_MAX_MONSTERS)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const t = o && typeof o.template === "string" ? MONSTERS[o.template] : undefined;
    const near = o ? anchorOf(o.near) : null;
    if (!o || !key || !t || t.elite || !near) {
      warn(`Et monster er sprunget over: ugyldig nøgle, skabelon ("${String(o?.template)}") eller sted ("${String(o?.near)}").`);
      continue;
    }
    const level = int(o.level, 1, GM_MAX_LEVEL, t.level);
    const faction = isFactionId(o.faction) && GM_FACTIONS.includes(o.faction) ? o.faction : t.faction;
    const power = num(o.power, 0.7, 1.4, 1);
    const rare = o.rare === true;
    const hp = Math.max(10, Math.round(scaleTemplate(t.maxHp, t.level, level, 1.6, 9) * power * (rare ? 1.8 : 1)));
    // Skaden måles pr. sekund, så et hurtigt monster ikke får samme slag som et langsomt.
    const dps = (t.damage[0] + t.damage[1]) / 2 / t.attackInterval;
    const dmgFactor = (scaleTemplate(dps, t.level, level, 1.3, 0.8) / dps) * Math.sqrt(power) * (rare ? 1.3 : 1);
    const kind = prefix + key;
    keyToMonster.set(key, kind);
    const def: MonsterDef = {
      kind,
      name: text(o.name, 40) || key,
      level,
      maxHp: hp,
      damage: [Math.max(1, Math.round(t.damage[0] * dmgFactor)), Math.max(1, Math.round(t.damage[1] * dmgFactor))],
      attackRange: t.attackRange,
      attackInterval: t.attackInterval,
      aggroRadius: t.aggroRadius,
      xp: Math.max(1, Math.round(scaleTemplate(t.xp, t.level, level, 1.4, 10) * (rare ? 2 : 1))),
      attackAnimation: t.attackAnimation,
      ...(t.projectile ? { projectile: t.projectile } : {}),
      model: t.model ?? t.kind,
      faction,
      ...(t.socialRadius ? { socialRadius: t.socialRadius } : {}),
      scale: num(o.scale, 0.8, 1.6, t.scale ?? 1),
      ...(rare ? { rare: true, dropBoost: 6 } : {}),
      respawn: rare ? 300 : 180,
      ...(t.classes ? { classes: t.classes } : {}),
      ...(t.roam ? { roam: t.roam } : {}),
      ...(o.neutral === true ? { traits: { neutral: true } } : {}),
    };
    batch.content.monsters.push(def);

    // Bytte: guld og udstyr efter sjældenhed.
    const lootObj = obj(o.loot) ?? {};
    const maxGold = 25 * level;
    const gold = arr(lootObj.gold, 2).map((g) => int(g, 0, maxGold, 0));
    const [g0 = Math.round(maxGold / 4), g1 = Math.round(maxGold / 2)] = gold;
    const entries: LootEntry[] = [];
    for (const e of arr(lootObj.items, 5)) {
      const eo = obj(e);
      const id = eo ? itemId(eo.id) : null;
      if (!eo || !id) continue;
      const cap = LOOT_CHANCE_CAP[ITEMS[id]?.rarity ?? "common"];
      entries.push({ items: [id], chance: num(eo.chance, 0.01, cap, cap / 2) });
    }
    if (entries.length === 0) entries.push({ items: ["potion"], chance: 0.5 });
    batch.content.loot.push({ kind, gold: [Math.min(g0, g1), Math.max(g0, g1)], entries });

    // Udstyr monstret bærer (og taber, se GEAR_CARRY_CHANCE).
    const gearObj = obj(o.gear) ?? {};
    for (const slot of GEAR_SLOTS) {
      const id = itemId(gearObj[slot]);
      if (id && ITEMS[id]?.slot === slot) batch.content.gear.push({ kind, slot, chance: 0.5, items: [[id, 1]] });
    }

    // Plads: tæt på en eksisterende gruppe, i samme zone.
    const count = rare ? 1 : int(o.count, 1, 4, 2);
    const angle = ((batch.content.spawns.length + 1) * 2.4) % (Math.PI * 2);
    batch.content.spawns.push({
      id: kind,
      zone: near.zone,
      x: Math.round((near.x + Math.cos(angle) * (near.radius + 6)) * 10) / 10,
      z: Math.round((near.z + Math.sin(angle) * (near.radius + 6)) * 10) / 10,
      radius: 5,
      mode: "fixed",
      members: [{ kind, count }],
      max: count,
      respawn: def.respawn,
      jitter: 0.3,
      enabled: true,
    });
  }

  // --- Begivenheder ---
  for (const x of arr(r.events, GM_MAX_EVENTS)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const near = o ? anchorOf(o.near) : null;
    if (!o || !key || !near) {
      warn(`En begivenhed er sprunget over: ugyldig nøgle eller sted ("${String(o?.near)}").`);
      continue;
    }
    const wave = obj(o.wave);
    let spawn: WorldEvent["spawn"] = null;
    const kind = wave ? monsterKind(wave.monster) : null;
    const def = kind ? (MONSTERS[kind] ?? batch.content.monsters.find((m) => m.kind === kind)) : undefined;
    if (wave && (!kind || !def || def.elite || def.rare)) warn(`Begivenhedens bølge er sprunget over: monstret ("${String(wave.monster)}") findes ikke eller er for sjældent.`);
    const id = `${prefix}ev_${key}`;
    const angle = (key.length * 1.7) % (Math.PI * 2);
    const x0 = Math.round((near.x + Math.cos(angle) * (near.radius + 5)) * 10) / 10;
    const z0 = Math.round((near.z + Math.sin(angle) * (near.radius + 5)) * 10) / 10;
    if (wave && kind && def && !def.elite && !def.rare) {
      const count = int(wave.count, 1, EVENT_MAX_WAVE, 3);
      spawn = { id, zone: near.zone, x: x0, z: z0, radius: 6, mode: "fixed", members: [{ kind, count }], max: count, respawn: 60, jitter: 0.3, enabled: true };
    }
    const name = text(o.name, 60) || key;
    batch.events ??= [];
    batch.events.push({
      id,
      name,
      description: text(o.description, 300),
      zone: near.zone,
      x: x0,
      z: z0,
      minutes: int(o.minutes, EVENT_MIN_MINUTES, EVENT_MAX_MINUTES, 30),
      xpBonus: Math.round(num(o.xpBonus, 0, EVENT_MAX_BONUS, 0) * 100) / 100,
      goldBonus: Math.round(num(o.goldBonus, 0, EVENT_MAX_BONUS, 0) * 100) / 100,
      startNews: text(o.startNews, 200) || `${name} er begyndt.`,
      endNews: text(o.endNews, 200) || `${name} er slut.`,
      spawn,
    });
  }

  // --- NPC'er ---
  const keyToNpc = new Map<string, string>();
  const existingNpcs = Object.keys(NPCS).filter((id) => id.startsWith(prefix)).length;
  const NPC_FACTIONS: readonly string[] = ["lindevang", "hedevogterne", "fredlose", "floddal"];
  for (const x of arr(r.npcs, GM_MAX_NPCS)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const base = o ? anchorOf(o.near) : null;
    if (!o || !key || !base || !isCharacterModel(o.model) || !text(o.name, 24) || !text(o.greeting, 600)) {
      warn(`En NPC er sprunget over: ugyldig nøgle, sted, model, navn eller hilsen ("${String(o?.key)}").`);
      continue;
    }
    if (existingNpcs + keyToNpc.size >= GM_TOTAL_NPCS) {
      warn("En NPC er sprunget over: der er allerede skabt så mange, som en session tillader.");
      break;
    }
    const angle = ((existingNpcs + keyToNpc.size + 1) * 1.3) % (Math.PI * 2);
    const nx = Math.round((base.x + Math.cos(angle) * (base.radius + 3)) * 10) / 10;
    const nz = Math.round((base.z + Math.sin(angle) * (base.radius + 3)) * 10) / 10;
    const equipment: Record<string, string> = {};
    const eq = obj(o.equipment) ?? {};
    for (const slot of GEAR_SLOTS) {
      const id = typeof eq[slot] === "string" ? (eq[slot] as string) : "";
      if (id && ITEMS[id]?.slot === slot) equipment[slot] = id;
    }
    const shop = arr(o.shop, GM_NPC_SHOP_MAX)
      .map((v) => (typeof v === "string" ? (keyToItem.get(v) ?? v) : ""))
      .filter((id) => {
        const it = ITEMS[id];
        return !!it && (it.kind === "equipment" || it.kind === "consumable") && (it.rarity === "common" || it.rarity === "uncommon") && it.level <= GM_MAX_LEVEL;
      });
    const id = `${prefix}n_${key}`;
    keyToNpc.set(key, id);
    const npc: NpcDef = {
      id,
      name: text(o.name, 24),
      title: text(o.title, 40) || "Rejsende",
      model: o.model,
      equipment,
      x: nx,
      z: nz,
      rotY: Math.round(Math.atan2(base.x - nx, base.z - nz) * 100) / 100,
      greeting: text(o.greeting, 600),
      ...(base.zone !== "start" ? { zone: base.zone } : {}),
      ...(typeof o.faction === "string" && NPC_FACTIONS.includes(o.faction) ? { faction: o.faction as NpcDef["faction"] } : {}),
      ...(shop.length > 0 ? { shop } : {}),
    };
    const guard = o.guard === true ? GM_GUARDS[npc.faction ?? "lindevang"] : undefined;
    if (guard && MONSTERS[guard]) npc.guard = guard;
    batch.content.npcs.push(npc);
  }

  // --- Justeringer af det, der findes ---
  const tweaks = buildTweaks(r.tweaks, warn);
  if (tweaks.length > 0) batch.tweaks = tweaks;

  // --- Quests ---
  const keyToQuest = new Map<string, string>();
  for (const x of arr(r.quests, GM_MAX_QUESTS)) {
    const o = obj(x);
    const key = o ? slug(o.key) : null;
    const giverId = o && typeof o.giver === "string" ? (keyToNpc.get(o.giver) ?? o.giver) : "";
    const giver = giverId ? (NPCS[giverId] ?? batch.content.npcs.find((n) => n.id === giverId)) : undefined;
    // Mål: `objectives` (kill, collect, talk, visit) eller den gamle genvej `kill`.
    const obtainable = (id: string) => Object.values(LOOT_TABLES).some((t) => t.entries.some((e) => e.items.includes(id))) || batch.content.loot.some((l) => l.entries.some((e) => e.items.includes(id)));
    const goals: QuestObjective[] = [];
    if (o) {
      const rawGoals = Array.isArray(o.objectives) ? o.objectives : o.kill ? [{ type: "kill", ...(obj(o.kill) ?? {}) }] : [];
      for (const g of rawGoals.slice(0, GM_MAX_OBJECTIVES * 2)) {
        if (goals.length >= GM_MAX_OBJECTIVES) break;
        const go = obj(g);
        if (!go) continue;
        if (go.type === "kill") {
          const monster = monsterKind(go.monster);
          if (monster) goals.push({ type: "kill", monster, count: int(go.count, 1, 12, 3) });
          else warn(`Quest "${key}": målet med monsteret "${String(go.monster)}" er ukendt og er fjernet.`);
        } else if (go.type === "collect") {
          const item = itemId(go.item ?? go.id);
          if (item && ITEMS[item]?.kind === "junk" && obtainable(item)) goals.push({ type: "collect", item, count: int(go.count, 1, 8, 3) });
          else warn(`Quest "${key}": "${String(go.item ?? go.id)}" kan ikke samles (ikke en samleting, eller ingen monstre taber den) og er fjernet.`);
        } else if (go.type === "talk") {
          const npcId = typeof go.npc === "string" ? (keyToNpc.get(go.npc) ?? go.npc) : "";
          const target = npcId ? (NPCS[npcId] ?? batch.content.npcs.find((n) => n.id === npcId)) : undefined;
          const message = text(go.text, 400);
          if (target && giver && target.id !== giver.id && message) goals.push({ type: "talk", npc: target.id, text: message, count: 1 });
          else warn(`Quest "${key}": en besked skal gå til en anden kendt NPC end giveren og have en tekst; målet er fjernet.`);
        } else if (go.type === "visit") {
          const at = anchorOf(go.near);
          if (at) goals.push({ type: "visit", zone: at.zone, x: at.x, z: at.z, radius: int(go.radius, 3, 20, 6), label: text(go.label, 60) || "Nå frem til stedet", count: 1 });
          else warn(`Quest "${key}": stedet "${String(go.near)}" findes ikke; målet er fjernet.`);
        }
      }
    }
    if (!o || !key || !giver || goals.length === 0) {
      warn(`En quest er sprunget over: ugyldig nøgle, giver ("${String(o?.giver)}") eller mål.`);
      continue;
    }
    const level = int(o.level, 1, GM_MAX_LEVEL, 1);
    const rewards = obj(o.rewards) ?? {};
    // En belønningsgenstand må ikke være langt over questens niveau, og en episk må kun være noget, spilmesteren selv har skabt.
    const rewardOk = (id: string | null): id is string => {
      const it = id ? ITEMS[id] : undefined;
      if (!id || !it) return false;
      if (it.rarity === "epic" && !id.startsWith("gm")) return false;
      if (it.level > level + GM_REWARD_LEVEL_SLACK) {
        warn(`Quest "${key}": belønningen "${it.name}" (niveau ${it.level}) er for høj til en quest på niveau ${level} og er fjernet.`);
        return false;
      }
      return true;
    };
    const items = arr(rewards.items, 2)
      .map((e) => {
        const eo = obj(e);
        const id = eo ? itemId(eo.id) : null;
        return rewardOk(id) ? { id, n: int(eo?.n, 1, ITEMS[id]!.stack > 1 ? 5 : 1, 1) } : null;
      })
      .filter((s): s is { id: string; n: number } => !!s);
    // Spilleren vælger én af 2-4 genstande ved aflevering.
    const choose = [...new Set(arr(rewards.choose, 4).map((e) => itemId(typeof e === "string" ? e : obj(e)?.id)).filter(rewardOk))].filter((id) => ITEMS[id]?.kind === "equipment");
    if (arr(rewards.choose, 4).length > 0 && choose.length < 2) warn(`Quest "${key}": et valg skal have mindst to gyldige genstande; valget er fjernet.`);
    // Tråden: denne quest kan først tages, når en anden er afleveret ("after": en eksisterende quest eller en nøgle fra dette svar).
    let requires: string | undefined;
    if (typeof o.after === "string" && o.after) {
      const wanted = keyToQuest.get(o.after) ?? o.after;
      const prev = QUESTS[wanted] ?? batch.content.quests.find((q) => q.id === wanted);
      let depth = 1;
      for (let p: QuestDef | undefined = prev; p?.requires && depth <= GM_MAX_CHAIN; p = QUESTS[p.requires] ?? batch.content.quests.find((q) => q.id === p!.requires)) depth++;
      if (!prev) warn(`Quest "${key}": "${o.after}" findes ikke, så den er ikke knyttet til en tråd.`);
      else if (depth >= GM_MAX_CHAIN) warn(`Quest "${key}": tråden er allerede ${GM_MAX_CHAIN} quests lang; ikke knyttet.`);
      else requires = prev.id;
    }
    // En genstand pr. klasse (spilleren får den, der passer til sin klasse).
    const classItem: Partial<Record<CharacterModel, string>> = {};
    const ci = obj(rewards.classItem) ?? {};
    for (const model of Object.keys(ci)) {
      if (!isCharacterModel(model)) continue;
      const id = itemId(ci[model]);
      const it = id ? ITEMS[id] : undefined;
      if (!rewardOk(id) || !it || it.kind !== "equipment") continue;
      if (it.classes && !it.classes.includes(model)) {
        warn(`Quest "${key}": "${it.name}" kan ikke bruges af klassen ${model} og er fjernet fra klassebelønningen.`);
        continue;
      }
      classItem[model] = id;
    }
    const factions: Partial<Record<FactionId, number>> = {};
    const fr = obj(rewards.factions) ?? {};
    for (const f of STANDING_FACTIONS) if (typeof fr[f] === "number") factions[f] = int(fr[f], -GM_MAX_QUEST_FACTION, GM_MAX_QUEST_FACTION, 0);
    const houses: Partial<Record<HouseId, number>> = {};
    const hr = obj(rewards.houses) ?? {};
    for (const id of HOUSE_IDS) if (typeof hr[id] === "number") houses[id] = int(hr[id], -200, 200, 0);
    const quest: QuestDef = {
      id: `${prefix}q_${key}`,
      name: text(o.name, 60) || key,
      giver: giver.id,
      level,
      offer: text(o.offer, 400) || "Der er arbejde at gøre.",
      progress: text(o.progress, 300) || "Er du ikke færdig endnu?",
      complete: text(o.complete, 300) || "Godt gået.",
      summary: text(o.summary, 160) || text(o.name, 60),
      objectives: goals,
      rewards: {
        xp: int(rewards.xp, 0, 25 * level * level + 100, 25 * level),
        gold: int(rewards.gold, 0, 20 * level + 20, 10 * level),
        ...(items.length > 0 ? { items } : {}),
        ...(choose.length >= 2 ? { choose } : {}),
        ...(Object.keys(classItem).length > 0 ? { classItem } : {}),
        ...(Object.values(factions).some((v) => v) ? { factions } : {}),
        ...(Object.keys(houses).length > 0 ? { houses } : {}),
      },
    };
    if (requires) {
      quest.requires = requires;
      const prev = QUESTS[requires] ?? batch.content.quests.find((q) => q.id === requires);
      if (prev && prev.level > quest.level) quest.level = prev.level;
    }
    keyToQuest.set(key, quest.id);
    batch.content.quests.push(quest);
  }

  batch.content = crossCheck(batch.content, (id) => id.startsWith(prefix), warn);
  return { batch, warnings };
}

/**
 * Tjekker det skabte indhold mod det eksisterende (monstre, NPC'er og genstande skal findes, pladser skal være
 * gyldige ...) med de samme regler som alt andet indhold. Kun rækker, hvor `mine(id)` gælder, beholdes.
 */
export function crossCheck(content: GeneratedContent, mine: (id: string) => boolean, warn: (m: string) => void = () => {}): GeneratedContent {
  const base = currentContent();
  const without = <T>(list: T[], id: (x: T) => string) => list.filter((x) => !content_ids.has(id(x)));
  const content_ids = new Set<string>([...content.monsters.map((m) => m.kind), ...content.quests.map((q) => q.id), ...content.spawns.map((s) => s.id)]);
  const all = {
    monsters: [...without(base.monsters, (m) => m.kind), ...content.monsters],
    npcs: [...base.npcs.filter((n) => !content.npcs.some((m) => m.id === n.id)), ...content.npcs],
    quests: [...without(base.quests, (q) => q.id), ...content.quests],
    gates: base.gates,
    loot: [...base.loot.filter((l) => !content.loot.some((n) => n.kind === l.kind)), ...content.loot],
    gear: [...base.gear.filter((g) => !content.gear.some((n) => n.kind === g.kind)), ...content.gear],
    spawns: [...without(base.spawns, (s) => s.id), ...content.spawns],
  };
  const checked = sanitizeContent(JSON.parse(JSON.stringify(all)));
  for (const w of checked.warnings) if (/gm\d+_/.test(w)) warn(w);
  // Kun det, der kom ind og klarede tjekket (ikke det, der i forvejen er registreret med samme forstavelse).
  const kinds = new Set([...content.monsters.map((m) => m.kind), ...content.loot.map((l) => l.kind), ...content.gear.map((g) => g.kind)]);
  return {
    items: content.items,
    monsters: checked.content.monsters.filter((m) => mine(m.kind) && content_ids.has(m.kind)),
    quests: checked.content.quests.filter((q) => mine(q.id) && content_ids.has(q.id)),
    loot: checked.content.loot.filter((l) => mine(l.kind) && kinds.has(l.kind)),
    gear: checked.content.gear.filter((g) => mine(g.kind) && kinds.has(g.kind)),
    spawns: checked.content.spawns.filter((s) => mine(s.id) && content_ids.has(s.id)),
    npcs: checked.content.npcs.filter((n) => mine(n.id) && content.npcs.some((m) => m.id === n.id)),
    places: content.places ?? [],
  };
}

/** Lægger det skabte indhold ind i spillets data (monstre, bytte, quests og pladser; genstandene registreres altid). */
export function registerGenerated(content: GeneratedContent) {
  registerGeneratedItems(content.items);
  addMonsters(content.monsters);
  for (const l of content.loot) (LOOT_TABLES as Record<string, { gold: readonly [number, number]; entries: readonly LootEntry[] }>)[l.kind] = { gold: l.gold, entries: l.entries };
  const slotOrder = (s: GearSlot) => GEAR_SLOTS.indexOf(s);
  const gear = MONSTER_GEAR as Record<string, Array<{ slot: GearSlot; chance: number; items: ReadonlyArray<readonly [string, number]> }>>;
  for (const g of content.gear) (gear[g.kind] ??= []).push({ slot: g.slot, chance: g.chance, items: g.items });
  for (const kind of new Set(content.gear.map((g) => g.kind))) gear[kind]!.sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
  for (const q of content.quests) (QUESTS as Record<string, QuestDef>)[q.id] = q;
  for (const s of content.spawns) SPAWNS[s.id] = s;
  for (const n of content.npcs ?? []) (NPCS as Record<string, NpcDef>)[n.id] = n;
  registerPlaces(content.places ?? []);
}

/**
 * Tager en fortrudt omgang ud igen: spawnrækker, NPC'er og steder. Monstertyper, bytte, quests og genstande
 * bliver liggende i hukommelsen (spillere kan have dem, og levende kroppe peger på dem) og forsvinder ved næste start.
 */
export function unregisterGenerated(content: Pick<GeneratedContent, "spawns" | "npcs" | "places">) {
  for (const s of content.spawns ?? []) delete SPAWNS[s.id];
  for (const n of content.npcs ?? []) delete (NPCS as Record<string, NpcDef>)[n.id];
  for (const p of content.places ?? []) delete PLACES[p.id];
}

/** Lægger flere sæt sammen. */
export function mergeGenerated(into: GeneratedContent, more: GeneratedContent) {
  into.items.push(...more.items);
  into.monsters.push(...more.monsters);
  into.loot.push(...more.loot);
  into.gear.push(...more.gear);
  into.quests.push(...more.quests);
  into.spawns.push(...more.spawns);
  into.npcs.push(...(more.npcs ?? []));
  into.places.push(...(more.places ?? []));
}



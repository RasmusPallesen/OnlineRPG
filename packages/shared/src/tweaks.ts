/**
 * Justeringer: spilmesteren kan ændre ting, der allerede findes, men kun inden for faste grænser og altid
 * regnet ud fra det ORIGINALE (ikke fra den forrige justering), så intet kan løbe løbsk over mange kald.
 *
 * - Monster: livspoint, skade, erfaring og opdagelsesradius som en faktor (0,7-1,5; elite og sjældne 0,85-1,25).
 * - NPC: titel og hilsen (tekst). En NPC med butik kan også få prisfaktor (0,8-1,25) og få varer sat til eller taget fra
 *   (højst 3 af hver; kun almindelige og usædvanlige varer, og kun varer fra den oprindelige butik kan fjernes).
 */
import { MONSTERS } from "./combat/monsters";
import { ITEMS } from "./items/items";
import { NPCS } from "./npc/npcs";

export const TWEAK_RANGE = { normal: [0.7, 1.5], strong: [0.85, 1.25] } as const;
export const GM_MAX_TWEAKS = 3;
export const PRICE_RANGE = [0.8, 1.25] as const;
export const SHOP_TWEAK_ITEMS = 3;
/** Højeste niveau en vare spilmesteren sætter i en butik må have. */
const SHOP_MAX_LEVEL = 14;

export type MonsterTweak = { target: "monster"; id: string; hp?: number; damage?: number; xp?: number; aggro?: number };
export type NpcTweak = { target: "npc"; id: string; title?: string; greeting?: string; priceFactor?: number; addItems?: string[]; removeItems?: string[] };
export type Tweak = MonsterTweak | NpcTweak;

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Hvor stærkt et monster må justeres: elite og sjældne har snævrere rammer. */
const rangeFor = (id: string) => {
  const m = MONSTERS[id];
  return m && (m.elite || m.rare) ? TWEAK_RANGE.strong : TWEAK_RANGE.normal;
};

const factor = (v: unknown, range: readonly [number, number]): number | undefined => {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const f = Math.round(Math.min(range[1], Math.max(range[0], v)) * 100) / 100;
  return f;
};

/** Renser AI'ens forslag til justeringer (ukendte mål og værdier uden virkning fjernes). */
export function buildTweaks(raw: unknown, warn: (m: string) => void = () => {}): Tweak[] {
  const out: Tweak[] = [];
  if (!Array.isArray(raw)) return out;
  for (const x of raw.slice(0, GM_MAX_TWEAKS)) {
    const o = obj(x);
    if (!o || typeof o.id !== "string") continue;
    if (o.target === "monster" && MONSTERS[o.id]) {
      const range = rangeFor(o.id);
      const t: MonsterTweak = { target: "monster", id: o.id };
      const hp = factor(o.hp, range);
      const damage = factor(o.damage, range);
      const xp = factor(o.xp, range);
      const aggro = factor(o.aggro, range);
      if (hp !== undefined) t.hp = hp;
      if (damage !== undefined) t.damage = damage;
      if (xp !== undefined) t.xp = xp;
      if (aggro !== undefined) t.aggro = aggro;
      if (Object.keys(t).length > 2) out.push(t);
    } else if (o.target === "npc" && NPCS[o.id]) {
      const t: NpcTweak = { target: "npc", id: o.id };
      const title = clean(o.title, 40);
      const greeting = clean(o.greeting, 600);
      if (title) t.title = title;
      if (greeting) t.greeting = greeting;
      const npcId: string = o.id;
      const base = baseNpcs.get(npcId) ?? { shop: NPCS[npcId]!.shop };
      if (base.shop) {
        const price = factor(o.priceFactor, PRICE_RANGE);
        if (price !== undefined) t.priceFactor = price;
        const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((i): i is string => typeof i === "string"))].slice(0, SHOP_TWEAK_ITEMS) : []);
        const add = ids(o.addItems).filter((i) => {
          const def = ITEMS[i];
          const ok = !!def && (def.kind === "equipment" || def.kind === "consumable") && (def.rarity === "common" || def.rarity === "uncommon") && def.level <= SHOP_MAX_LEVEL;
          if (!ok) warn(`${NPCS[npcId]!.name}: varen "${i}" kan ikke sættes til salg og er fjernet.`);
          return ok;
        });
        const remove = ids(o.removeItems).filter((i) => {
          const ok = base.shop!.includes(i);
          if (!ok) warn(`${NPCS[npcId]!.name}: "${i}" er ikke i den oprindelige butik og kan ikke fjernes.`);
          return ok;
        });
        if (Array.isArray(o.addItems)) t.addItems = add;
        if (Array.isArray(o.removeItems) && base.shop.length - remove.length >= 1) t.removeItems = remove;
      } else if (o.priceFactor !== undefined || o.addItems !== undefined || o.removeItems !== undefined) {
        warn(`${NPCS[npcId]!.name} har ingen butik: pris og varer er sprunget over.`);
      }
      if (Object.keys(t).length > 2) out.push(t);
    } else {
      warn(`En justering er sprunget over: ukendt mål ("${String(o.target)}" ${String(o.id)}).`);
    }
  }
  return out;
}

const baseMonsters = new Map<string, { maxHp: number; damage: [number, number]; xp: number; aggroRadius: number }>();
const baseNpcs = new Map<string, { title: string; greeting: string; shop?: readonly string[]; priceFactor?: number }>();
/** De gældende justeringer (den nyeste pr. mål og felt vinder). */
const active = new Map<string, Tweak>();

/** Lægger justeringerne ind i spillets data. Regnes altid ud fra de originale værdier. */
export function applyTweaks(tweaks: readonly Tweak[]) {
  for (const t of tweaks) {
    if (t.target === "monster") {
      const def = MONSTERS[t.id];
      if (!def) continue;
      if (!baseMonsters.has(t.id)) baseMonsters.set(t.id, { maxHp: def.maxHp, damage: [def.damage[0], def.damage[1]], xp: def.xp, aggroRadius: def.aggroRadius });
      const key = `m:${t.id}`;
      const merged = { ...((active.get(key) as MonsterTweak | undefined) ?? { target: "monster", id: t.id }), ...t } as MonsterTweak;
      active.set(key, merged);
      const b = baseMonsters.get(t.id)!;
      MONSTERS[t.id] = {
        ...def,
        maxHp: Math.max(1, Math.round(b.maxHp * (merged.hp ?? 1))),
        damage: [Math.max(1, Math.round(b.damage[0] * (merged.damage ?? 1))), Math.max(1, Math.round(b.damage[1] * (merged.damage ?? 1)))],
        xp: Math.max(0, Math.round(b.xp * (merged.xp ?? 1))),
        aggroRadius: Math.round(b.aggroRadius * (merged.aggro ?? 1) * 10) / 10,
      };
    } else {
      const npc = NPCS[t.id];
      if (!npc) continue;
      if (!baseNpcs.has(t.id)) baseNpcs.set(t.id, { title: npc.title, greeting: npc.greeting, shop: npc.shop, priceFactor: npc.priceFactor });
      const key = `n:${t.id}`;
      const merged = { ...((active.get(key) as NpcTweak | undefined) ?? { target: "npc", id: t.id }), ...t } as NpcTweak;
      active.set(key, merged);
      const b = baseNpcs.get(t.id)!;
      const next = { ...npc, title: merged.title ?? b.title, greeting: merged.greeting ?? b.greeting };
      if (b.shop) {
        const removed = new Set(merged.removeItems ?? []);
        const shop = b.shop.filter((i) => !removed.has(i));
        for (const i of merged.addItems ?? []) if (!shop.includes(i) && ITEMS[i]) shop.push(i);
        next.shop = shop;
        const price = merged.priceFactor ?? b.priceFactor;
        if (price !== undefined && price !== 1) next.priceFactor = price;
        else delete next.priceFactor;
      }
      NPCS[t.id] = next;
    }
  }
}

/** En kort tekst om en justering (til kvitteringen og GM-skærmen). */
export function describeTweak(t: Tweak): string {
  if (t.target === "npc") {
    const name = NPCS[t.id]?.name ?? t.id;
    const pct = (f: number) => (f === 1 ? "som før" : `${f > 1 ? "+" : ""}${Math.round((f - 1) * 100)} %`);
    const names = (ids: string[]) => ids.map((i) => ITEMS[i]?.name ?? i).join(", ");
    return `${name}: ${[t.title ? `titel "${t.title}"` : "", t.greeting ? "ny hilsen" : "", t.priceFactor !== undefined ? `priser ${pct(t.priceFactor)}` : "", t.addItems?.length ? `sælger nu ${names(t.addItems)}` : "", t.removeItems?.length ? `sælger ikke længere ${names(t.removeItems)}` : ""].filter(Boolean).join(", ")}`;
  }
  const name = MONSTERS[t.id]?.name ?? t.id;
  const pct = (f?: number) => (f === undefined ? "" : f === 1 ? "som før" : `${f > 1 ? "+" : ""}${Math.round((f - 1) * 100)} %`);
  return `${name}: ${[t.hp !== undefined ? `liv ${pct(t.hp)}` : "", t.damage !== undefined ? `skade ${pct(t.damage)}` : "", t.xp !== undefined ? `erfaring ${pct(t.xp)}` : "", t.aggro !== undefined ? `syn ${pct(t.aggro)}` : ""].filter(Boolean).join(", ")}`;
}

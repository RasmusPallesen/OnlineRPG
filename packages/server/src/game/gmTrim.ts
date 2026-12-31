import { GEAR_SLOTS, type GearRow, type GmBatch, type LootRow, type QuestDef } from "@onlinerpg/shared";

const kindsOf = (q: QuestDef) => q.objectives.flatMap((o) => (o.type === "kill" ? [o.monster] : []));
const itemsOf = (q: QuestDef) => q.objectives.flatMap((o) => (o.type === "collect" ? [o.item] : []));
const npcsOf = (q: QuestDef) => [q.giver, ...q.objectives.flatMap((o) => (o.type === "talk" ? [o.npc] : []))];

/**
 * Skærer et svar ned til højst `max` ting og beholder de første: begivenheder, monstre, quests, personer, steder,
 * justeringer og til sidst genstande. Det, en ting ikke kan undvære (questens giver, begivenhedens monster), følger
 * med eller også falder den ud. En genstand, der ikke er plads til, tages ud af bytte og belønninger.
 * Returnerer, hvor mange ting der blev fjernet.
 */
export function trimBatch(batch: GmBatch, max: number): number {
  const c = batch.content;
  const events = batch.events ?? [];
  const tweaks = batch.tweaks ?? [];
  const all = new Set<string>([...events.map((e) => e.id), ...c.monsters.map((m) => m.kind), ...c.quests.map((q) => q.id), ...c.npcs.map((n) => n.id), ...c.places.map((p) => p.id), ...c.items.map((i) => i.id)]);
  const total = all.size + tweaks.length;
  if (total <= max) return 0;

  /** Det skabte, som en ting ikke kan være uden. */
  const needs = (id: string, seen = new Set<string>()): Set<string> => {
    if (!all.has(id) || seen.has(id)) return seen;
    seen.add(id);
    const quest = c.quests.find((q) => q.id === id);
    const event = events.find((e) => e.id === id);
    if (event) for (const m of event.spawn?.members ?? []) needs(m.kind, seen);
    if (quest) {
      for (const dep of [...npcsOf(quest), ...kindsOf(quest), ...(quest.requires ? [quest.requires] : [])]) needs(dep, seen);
      for (const item of itemsOf(quest)) {
        needs(item, seen);
        // En skabt samleting skal have nogen, der taber den.
        if (all.has(item)) for (const l of c.loot) if (l.entries.some((e) => e.items.includes(item))) needs(l.kind, seen);
      }
    }
    return seen;
  };

  const kept = new Set<string>();
  const take = (id: string) => {
    const more = [...needs(id)].filter((x) => !kept.has(x));
    if (kept.size + more.length <= max) for (const x of more) kept.add(x);
  };
  for (const e of events) take(e.id);
  for (const m of c.monsters) take(m.kind);
  for (const q of c.quests) take(q.id);
  for (const n of c.npcs) take(n.id);
  for (const p of c.places) take(p.id);
  const keptTweaks = tweaks.slice(0, Math.max(0, max - kept.size));
  for (const i of c.items) if (kept.size + keptTweaks.length < max) kept.add(i.id);

  const ok = (item: string) => !all.has(item) || kept.has(item);
  batch.events = events.filter((e) => kept.has(e.id));
  batch.tweaks = keptTweaks;
  c.monsters = c.monsters.filter((m) => kept.has(m.kind));
  c.spawns = c.spawns.filter((s) => s.members.every((m) => ok(m.kind)));
  c.npcs = c.npcs.filter((n) => kept.has(n.id)).map((n) => ({
    ...n,
    ...(n.shop ? { shop: n.shop.some(ok) ? n.shop.filter(ok) : undefined } : {}),
    ...(n.equipment ? { equipment: Object.fromEntries(Object.entries(n.equipment).filter(([, id]) => id && ok(id))) } : {}),
  }));
  c.places = c.places.filter((p) => kept.has(p.id));
  c.items = c.items.filter((i) => kept.has(i.id));
  c.gear = c.gear.filter((g) => ok(g.kind) && GEAR_SLOTS.includes(g.slot)).map((g): GearRow => ({ ...g, items: g.items.filter(([id]) => ok(id)) })).filter((g) => g.items.length > 0);
  c.loot = c.loot.filter((l) => ok(l.kind)).map((l): LootRow => ({ ...l, entries: l.entries.map((e) => ({ ...e, items: e.items.filter(ok) })).filter((e) => e.items.length > 0) }));
  c.quests = c.quests.filter((q) => kept.has(q.id)).map((q) => {
    const { items, choose, classItem, ...rest } = q.rewards;
    const left = choose?.filter(ok) ?? [];
    const own = Object.entries(classItem ?? {}).filter(([, id]) => id && ok(id));
    // Er der kun ét valg tilbage, er det ikke længere et valg: så får alle det.
    const fixed = [...(items ?? []).filter((s) => ok(s.id)), ...(left.length === 1 ? [{ id: left[0]!, n: 1 }] : [])];
    return { ...q, rewards: { ...rest, ...(fixed.length ? { items: fixed } : {}), ...(left.length >= 2 ? { choose: left } : {}), ...(own.length ? { classItem: Object.fromEntries(own) } : {}) } };
  });
  return total - kept.size - keptTweaks.length;
}

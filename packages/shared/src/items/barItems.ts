import type { AbilityId } from "../combat/abilities";
import type { ItemStack } from "./inventory";
import { ITEMS, isItemId, type ItemId } from "./items";

/** Drikke, måltider og andet til forbrug på handlingslinjen (6.182): genstandens id med "item:" foran. */
export type BarItem = `item:${string}`;
/** Det, en plads på handlingslinjen kan rumme. */
export type BarSlot = AbilityId | BarItem;

const PREFIX = "item:";

/** Kan genstanden ligge på handlingslinjen? Kun det, man bruger op. */
export const fitsBar = (id: ItemId): boolean => ITEMS[id]?.kind === "consumable";
export const barItem = (id: ItemId): BarItem => `${PREFIX}${id}`;

/** Genstanden bag en plads; null, hvis det er en evne eller noget, der ikke kan ligge der. */
export function itemOfBar(slot: unknown): ItemId | null {
  if (typeof slot !== "string" || !slot.startsWith(PREFIX)) return null;
  const id = slot.slice(PREFIX.length);
  return isItemId(id) && fitsBar(id) ? id : null;
}

/** Pladsen i tasken, et tryk bruger af: den bedste kvalitet først, og så den mindste stak. -1, hvis der ingen er. */
export function stackForBar(bag: ReadonlyArray<ItemStack | null>, id: ItemId): number {
  let best = -1;
  bag.forEach((s, i) => {
    if (s?.id !== id) return;
    const b = bag[best];
    const better = b ? (s.made?.q ?? 1) - (b.made?.q ?? 1) : 1;
    if (better > 0 || (better === 0 && s.n < b!.n)) best = i;
  });
  return best;
}

import type { CharacterModel } from "../constants";
import { EQUIP_SLOTS, ITEMS, equipProblem, fitsSlot, isItemId, slotsFor, sumStats, type EquipSlot, type ItemId, type ItemStats } from "./items";

/** Pladser i selve tasken (uden ekstra rygsække). */
export const BAG_SIZE = 20;
/** Hvor mange ekstra rygsække man kan have monteret. */
export const MAX_EXTRA_BAGS = 4;
export const MAX_GOLD = 1_000_000_000;

export interface ItemStack {
  id: ItemId;
  /** Antal (mindst 1). */
  n: number;
}

export type Equipment = Partial<Record<EquipSlot, ItemId>>;

/** Det der gemmes i databasen og sendes til klienten. */
export interface InventoryData {
  gold: number;
  /** BAG_SIZE pladser plus pladserne i de monterede rygsække; null er en tom plads. */
  bag: Array<ItemStack | null>;
  /** Monterede ekstra rygsække i rækkefølge: deres pladser ligger efter de første BAG_SIZE. */
  bags: ItemId[];
  equipment: Equipment;
  /** Nøgleringen: nøgler fylder intet i tasken, bruges ikke op og tabes ikke. */
  keys: ItemId[];
}

export type InventoryProblem = "full" | "class" | "level" | "slot" | "invalid" | "bags";

export const INVENTORY_PROBLEM_TEXT: Record<InventoryProblem, string> = {
  full: "Din taske er fuld.",
  class: "Din klasse kan ikke bruge den.",
  level: "Dit niveau er for lavt.",
  slot: "Det kan du ikke tage på.",
  invalid: "Det kan du ikke.",
  bags: "Du har allerede monteret alle de rygsække, du kan bære.",
};

/** Antal pladser i tasken med disse rygsække monteret. */
export function bagCapacity(bags: readonly ItemId[]): number {
  return BAG_SIZE + bags.reduce((n, id) => n + (ITEMS[id]?.bagSlots ?? 0), 0);
}

const STARTER: Record<CharacterModel, ItemId[]> = {
  knight: ["worn_sword", "wooden_shield", "knight_helmet"],
  barbarian: ["worn_greataxe", "barbarian_hat"],
  mage: ["apprentice_staff", "mage_hat"],
  rogue: ["worn_knife", "worn_offhand_knife"],
  priest: ["apprentice_staff", "novice_robe"],
};

/** Udstyret en ny figur starter med, plus et par drikke. */
export function starterInventory(model: CharacterModel): InventoryData {
  const equipment: Equipment = {};
  for (const id of STARTER[model]) equipment[slotsFor(ITEMS[id]!.slot!)[0]!] = id;
  const bag: Array<ItemStack | null> = Array.from({ length: BAG_SIZE }, () => null);
  bag[0] = { id: "minor_potion", n: 3 };
  return { gold: 0, bag, equipment, keys: [], bags: [] };
}

/**
 * Læser en gemt taske og retter alt, der ikke giver mening (ukendte
 * genstande, for store stakke, udstyr i forkert plads). Mangler den helt,
 * får figuren startudstyret.
 */
export function sanitizeInventory(raw: unknown, model: CharacterModel): InventoryData {
  if (!raw || typeof raw !== "object") return starterInventory(model);
  const r = raw as Partial<InventoryData>;
  const gold = Number.isInteger(r.gold) ? Math.min(Math.max(r.gold as number, 0), MAX_GOLD) : 0;
  const bags = Array.isArray(r.bags)
    ? r.bags.filter((b): b is ItemId => isItemId(b) && ITEMS[b]!.kind === "bag").slice(0, MAX_EXTRA_BAGS)
    : [];
  const bag: Array<ItemStack | null> = Array.from({ length: bagCapacity(bags) }, (_, i) => {
    const s = Array.isArray(r.bag) ? (r.bag[i] as ItemStack | null | undefined) : null;
    if (!s || !isItemId(s.id) || !Number.isInteger(s.n) || s.n < 1) return null;
    return { id: s.id, n: Math.min(s.n, ITEMS[s.id]!.stack) };
  });
  const equipment: Equipment = {};
  const eq = (r.equipment ?? {}) as Record<string, unknown>;
  for (const slot of EQUIP_SLOTS) {
    const id = eq[slot];
    if (isItemId(id) && fitsSlot(ITEMS[id], slot)) equipment[slot] = id;
  }
  if (equipment.mainHand && ITEMS[equipment.mainHand]!.twoHanded) delete equipment.offHand;
  const keys = Array.isArray(r.keys)
    ? [...new Set(r.keys.filter((k): k is ItemId => isItemId(k) && ITEMS[k]!.kind === "key"))]
    : [];
  return { gold, bag, equipment, keys, bags };
}

/**
 * En figurs taske og udstyr. Alle ændringer går gennem metoderne, som
 * håndhæver reglerne (plads, klasse, niveau, tohåndsvåben). Bruges på
 * serveren; klienten viser blot den kopi, den får tilsendt.
 */
export class Inventory {
  gold: number;
  readonly bag: Array<ItemStack | null>;
  readonly equipment: Equipment;
  readonly keys: ItemId[];
  /** Monterede ekstra rygsække. */
  readonly bags: ItemId[];

  constructor(
    data: InventoryData,
    readonly model: CharacterModel,
  ) {
    const clean = sanitizeInventory(data, model);
    this.gold = clean.gold;
    this.bag = clean.bag;
    this.equipment = clean.equipment;
    this.keys = clean.keys;
    this.bags = clean.bags;
  }

  toJSON(): InventoryData {
    return {
      gold: this.gold,
      bag: this.bag.map((s) => (s ? { ...s } : null)),
      equipment: { ...this.equipment },
      keys: [...this.keys],
      bags: [...this.bags],
    };
  }

  stats(): ItemStats {
    return sumStats(Object.values(this.equipment));
  }

  addGold(amount: number) {
    this.gold = Math.min(MAX_GOLD, this.gold + Math.max(0, Math.floor(amount)));
  }

  hasKey(id: ItemId): boolean {
    return this.keys.includes(id);
  }

  count(id: ItemId): number {
    return this.bag.reduce((sum, s) => sum + (s?.id === id ? s.n : 0), 0);
  }

  /** Lægger genstande i tasken (fylder stakke op først). Returnerer hvor mange der ikke var plads til. */
  add(id: ItemId, n: number): number {
    const def = ITEMS[id];
    if (!def || n <= 0) return Math.max(0, n);
    // Nøgler går på nøgleringen (og kun én af hver).
    if (def.kind === "key") {
      if (!this.keys.includes(id)) this.keys.push(id);
      return 0;
    }
    let left = n;
    for (const s of this.bag) {
      if (left === 0) break;
      if (s?.id === id && s.n < def.stack) {
        const put = Math.min(left, def.stack - s.n);
        s.n += put;
        left -= put;
      }
    }
    for (let i = 0; i < this.bag.length && left > 0; i++) {
      if (this.bag[i]) continue;
      const put = Math.min(left, def.stack);
      this.bag[i] = { id, n: put };
      left -= put;
    }
    return left;
  }

  /** Fjerner `n` af en genstand (fra de bagerste stakke først). Returnerer om der var nok. */
  remove(id: ItemId, n: number): boolean {
    if (n <= 0) return true;
    if (this.count(id) < n) return false;
    let left = n;
    for (let i = this.bag.length - 1; i >= 0 && left > 0; i--) {
      if (this.bag[i]?.id === id) left -= this.take(i, left)!.n;
    }
    return true;
  }

  /** Er der plads til alle disse genstande? */
  fits(items: readonly ItemStack[]): boolean {
    const copy = new Inventory(this.toJSON(), this.model);
    return items.every((s) => copy.add(s.id, s.n) === 0);
  }

  /** Fjerner `n` fra en plads i tasken. */
  take(index: number, n = 1): ItemStack | null {
    const s = this.bag[index];
    if (!s || n < 1) return null;
    const taken = Math.min(n, s.n);
    s.n -= taken;
    if (s.n === 0) this.bag[index] = null;
    return { id: s.id, n: taken };
  }

  /**
   * Tager en genstand fra tasken på. Det den erstatter, lægges i tasken.
   * Ringe og øreringe kan sidde to steder: uden `target` kommer de i den
   * første ledige plads (eller den første, hvis begge er optaget).
   */
  equip(index: number, level: number, target?: EquipSlot): InventoryProblem | null {
    const stack = this.bag[index];
    if (!stack) return "invalid";
    const def = ITEMS[stack.id]!;
    const problem = equipProblem(def, this.model, level);
    if (problem) return problem;
    const options = slotsFor(def.slot!);
    if (target !== undefined && !options.includes(target)) return "slot";
    const slot = target ?? options.find((s) => !this.equipment[s]) ?? options[0]!;

    // Det der skal af: det der sidder i pladsen, og evt. den anden hånd.
    const off: EquipSlot[] = [];
    if (this.equipment[slot]) off.push(slot);
    if (def.twoHanded && this.equipment.offHand) off.push("offHand");
    if (slot === "offHand" && this.equipment.mainHand && ITEMS[this.equipment.mainHand]!.twoHanded) off.push("mainHand");

    // Pladsen genstanden kommer fra, bliver ledig.
    const free = [index, ...this.emptySlots()];
    if (off.length > free.length) return "full";
    this.bag[index] = null;
    off.forEach((s, i) => {
      this.bag[free[i]!] = { id: this.equipment[s]!, n: 1 };
      delete this.equipment[s];
    });
    this.equipment[slot] = stack.id;
    return null;
  }

  /** Monterer en rygsæk fra tasken: tasken får flere pladser. */
  mountBag(index: number): InventoryProblem | null {
    const stack = this.bag[index];
    if (!stack || ITEMS[stack.id]?.kind !== "bag") return "invalid";
    if (this.bags.length >= MAX_EXTRA_BAGS) return "bags";
    this.bag[index] = null;
    this.bags.push(stack.id);
    for (let i = 0; i < ITEMS[stack.id]!.bagSlots!; i++) this.bag.push(null);
    return null;
  }

  /**
   * Tager en monteret rygsæk af og lægger den i tasken. Det, der lå i dens
   * pladser, flyttes til ledige pladser; er der ikke plads, sker intet.
   */
  unmountBag(n: number): InventoryProblem | null {
    const id = this.bags[n];
    if (!id) return "invalid";
    const size = ITEMS[id]!.bagSlots!;
    const start = bagCapacity(this.bags.slice(0, n));
    const kept = [...this.bag.slice(0, start), ...this.bag.slice(start + size)];
    const displaced = this.bag.slice(start, start + size).filter((s): s is ItemStack => !!s);
    const free = kept.flatMap((s, i) => (s ? [] : [i]));
    if (free.length < displaced.length + 1) return "full";
    for (const s of [...displaced, { id, n: 1 }]) kept[free.shift()!] = s;
    this.bag.length = 0;
    this.bag.push(...kept);
    this.bags.splice(n, 1);
    return null;
  }

  /** Tager udstyr af og lægger det i tasken (på `toIndex`, hvis den er tom). */
  unequip(slot: EquipSlot, toIndex?: number): InventoryProblem | null {
    const id = this.equipment[slot];
    if (!id) return "invalid";
    const target = toIndex !== undefined && this.bag[toIndex] === null ? toIndex : this.emptySlots()[0];
    if (target === undefined) return "full";
    this.bag[target] = { id, n: 1 };
    delete this.equipment[slot];
    return null;
  }

  /** Flytter en plads i tasken: slår stakke sammen eller bytter. */
  move(from: number, to: number): InventoryProblem | null {
    if (!this.validIndex(from) || !this.validIndex(to) || from === to) return "invalid";
    const a = this.bag[from];
    const b = this.bag[to] ?? null;
    if (!a) return "invalid";
    if (b && b.id === a.id) {
      const room = ITEMS[a.id]!.stack - b.n;
      const put = Math.min(room, a.n);
      b.n += put;
      a.n -= put;
      if (a.n === 0) this.bag[from] = null;
      return null;
    }
    this.bag[from] = b ?? null;
    this.bag[to] = a;
    return null;
  }

  private emptySlots(): number[] {
    const result: number[] = [];
    this.bag.forEach((s, i) => {
      if (!s) result.push(i);
    });
    return result;
  }

  validIndex(i: unknown): i is number {
    return Number.isInteger(i) && (i as number) >= 0 && (i as number) < this.bag.length;
  }
}

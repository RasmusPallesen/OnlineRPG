import { SILVER } from "../coins";
import type { CharacterModel } from "../constants";
import { gearStats, sameMade, sanitizeMade, type EquipmentMade, type Made } from "../crafting/made";
import { sanitizePouch, type MaterialId, type Pouch } from "../crafting/materials";
import { ARMOR_CLASSES, ARMOR_SLOTS, armorFamily, wearable } from "./armorTypes";
import { EQUIP_SLOTS, ITEMS, MAX_TORCH_BURN, equipProblem, equipTarget, fitsBesideTwoHanded, fitsSlot, isItemId, isTorch, slotsFor, type EquipSlot, type ItemId, type ItemStats } from "./items";

/** Pladser i selve tasken (uden ekstra rygsække). */
export const BAG_SIZE = 20;
/** Hvor mange ekstra rygsække man kan have monteret. */
export const MAX_EXTRA_BAGS = 4;
/** Den største pung, i kobber (100.000 platin). */
export const MAX_COPPER = 100_000_000_000;

export interface ItemStack {
  id: ItemId;
  /** Antal (mindst 1). */
  n: number;
  /** En brugt fakkel: sekunder den kan brænde endnu (udeladt = frisk). Stables ikke. */
  burn?: number;
  /** Håndlavet udstyr: kvalitet, mester og navn (6.161). */
  made?: Made;
}

/** Er to stakke helt ens? En brugt fakkel og et håndlavet sværd er ikke som de andre. */
export const sameStack = (a: Omit<ItemStack, "n">, b: Omit<ItemStack, "n">): boolean => a.id === b.id && a.burn === b.burn && sameMade(a.made, b.made);

export type Equipment = Partial<Record<EquipSlot, ItemId>>;

/** Det der gemmes i databasen og sendes til klienten. */
export interface InventoryData {
  /** Pungen i kobber (coins.ts). */
  copper: number;
  /** BAG_SIZE pladser plus pladserne i de monterede rygsække; null er en tom plads. */
  bag: Array<ItemStack | null>;
  /** Monterede ekstra rygsække i rækkefølge: deres pladser ligger efter de første BAG_SIZE. */
  bags: ItemId[];
  equipment: Equipment;
  /** Nøgleringen: nøgler fylder intet i tasken, bruges ikke op og tabes ikke. */
  keys: ItemId[];
  /** Sekunder faklen i venstre hånd kan brænde endnu (kun når der er en fakkel i hånden). */
  torch?: number;
  /** Det håndlavede udstyr, man har på: kvalitet, mester og navn pr. plads. */
  made?: EquipmentMade;
  /** Materialepungen til fagene. */
  pouch?: Pouch;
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

/** Simpelt tøj uden værdier, så nye figurer ikke går rundt i lændeklæde. */
const CLOTHES: ItemId[] = ["simple_shirt", "simple_trousers", "simple_shoes"];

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
  // Klassens eget udstyr kommer sidst og vinder pladsen (præstens kåbe).
  for (const id of [...CLOTHES, ...STARTER[model]]) equipment[slotsFor(ITEMS[id]!.slot!)[0]!] = id;
  const bag: Array<ItemStack | null> = Array.from({ length: BAG_SIZE }, () => null);
  bag[0] = { id: "minor_potion", n: 3 };
  return { copper: 0, bag, equipment, keys: [], bags: [] };
}

/** Én stak fra databasen: ukendte og fremmanede ting bliver til en tom plads, og for store stakke skæres til. */
export function sanitizeStack(raw: unknown): ItemStack | null {
  const s = raw as Partial<ItemStack> | null | undefined;
  if (!s || typeof s !== "object" || !isItemId(s.id) || !Number.isInteger(s.n) || s.n! < 1) return null;
  // Fremmanede ting ligger aldrig i tasken.
  if (ITEMS[s.id]!.conjured) return null;
  if (isTorch(s.id) && typeof s.burn === "number" && Number.isFinite(s.burn)) {
    return s.burn > 0 ? { id: s.id, n: 1, burn: Math.min(s.burn, MAX_TORCH_BURN) } : null;
  }
  const made = sanitizeMade(s.made, s.id);
  return { id: s.id, n: Math.min(s.n!, ITEMS[s.id]!.stack), ...(made ? { made } : {}) };
}

/** En række på `length` pladser. */
export const sanitizeStacks = (raw: unknown, length: number): Array<ItemStack | null> => Array.from({ length }, (_, i) => sanitizeStack(Array.isArray(raw) ? raw[i] : null));

/**
 * Læser en gemt taske og retter alt, der ikke giver mening (ukendte
 * genstande, for store stakke, udstyr i forkert plads). Mangler den helt,
 * får figuren startudstyret.
 */
export function sanitizeInventory(raw: unknown, model: CharacterModel): InventoryData {
  if (!raw || typeof raw !== "object") return starterInventory(model);
  const r = raw as Partial<InventoryData> & { gold?: unknown };
  // Tasker fra før de fire mønter (6.165) har `gold`: ét gammelt guld er ét sølv.
  const coins = r.copper === undefined && Number.isInteger(r.gold) ? (r.gold as number) * SILVER : r.copper;
  const copper = Number.isInteger(coins) ? Math.min(Math.max(coins as number, 0), MAX_COPPER) : 0;
  const bags = Array.isArray(r.bags)
    ? r.bags.filter((b): b is ItemId => isItemId(b) && ITEMS[b]!.kind === "bag").slice(0, MAX_EXTRA_BAGS)
    : [];
  const bag = sanitizeStacks(r.bag, bagCapacity(bags));
  const equipment: Equipment = {};
  const eq = (r.equipment ?? {}) as Record<string, unknown>;
  for (const slot of EQUIP_SLOTS) {
    const id = eq[slot];
    if (isItemId(id) && fitsSlot(ITEMS[id], slot)) equipment[slot] = id;
  }
  if (equipment.mainHand && equipment.offHand && ITEMS[equipment.mainHand]!.twoHanded && !fitsBesideTwoHanded(equipment.offHand, equipment.mainHand)) {
    delete equipment.offHand;
  }
  const torch = isTorch(equipment.offHand)
    ? typeof r.torch === "number" && Number.isFinite(r.torch)
      ? Math.min(Math.max(r.torch, 0), MAX_TORCH_BURN)
      : ITEMS[equipment.offHand!]!.burn!
    : undefined;
  // En fakkel, der er brændt helt ned, er væk.
  if (torch === 0) delete equipment.offHand;
  const keys = Array.isArray(r.keys)
    ? [...new Set(r.keys.filter((k): k is ItemId => isItemId(k) && ITEMS[k]!.kind === "key"))]
    : [];
  const made: EquipmentMade = {};
  for (const [slot, id] of Object.entries(equipment) as [EquipSlot, ItemId][]) {
    const m = sanitizeMade((r.made as Record<string, unknown> | undefined)?.[slot], id);
    if (m) made[slot] = m;
  }
  const pouch = sanitizePouch(r.pouch);
  return {
    copper, bag, equipment, keys, bags,
    ...(torch ? { torch } : {}),
    ...(Object.keys(made).length > 0 ? { made } : {}),
    ...(Object.keys(pouch).length > 0 ? { pouch } : {}),
  };
}

/**
 * Rustning, som figurens klasse ikke længere må bære (6.198), skiftes, når figuren kommer ind i spillet: findes den i en
 * anden type, får man den tungeste, klassen kan bære, på samme niveau og med samme sjældenhed. Ellers lægges den i
 * tasken. Er tasken fuld, bliver den siddende til næste gang, så intet går tabt.
 */
export function refitArmor(data: InventoryData, model: CharacterModel): { inventory: InventoryData; swapped: string[]; bagged: string[] } {
  const inventory: InventoryData = { ...data, bag: [...data.bag], equipment: { ...data.equipment }, ...(data.made ? { made: { ...data.made } } : {}) };
  const swapped: string[] = [], bagged: string[] = [];
  for (const slot of ARMOR_SLOTS) {
    const id = inventory.equipment[slot];
    const def = id ? ITEMS[id] : undefined;
    if (!id || !def?.armorType || ARMOR_CLASSES[def.armorType].includes(model)) continue;
    const family = armorFamily(id);
    const other = family && [...wearable(model)].reverse().map((t) => family[t]).find((v) => v);
    if (other) {
      inventory.equipment[slot] = other;
      swapped.push(ITEMS[other]!.name);
      continue;
    }
    const free = inventory.bag.indexOf(null);
    if (free < 0) continue;
    const made = inventory.made?.[slot];
    inventory.bag[free] = { id, n: 1, ...(made ? { made } : {}) };
    delete inventory.equipment[slot];
    delete inventory.made?.[slot];
    bagged.push(def.name);
  }
  return { inventory, swapped, bagged };
}

/** Den gemte taske uden fremmanede ting (de forsvinder, når man logger ud). */
export function withoutConjured(data: InventoryData): InventoryData {
  const off = data.equipment.offHand;
  if (!off || !ITEMS[off]?.conjured) return data;
  const equipment = { ...data.equipment };
  delete equipment.offHand;
  const { torch: _torch, ...rest } = data;
  return { ...rest, equipment };
}

/**
 * En figurs taske og udstyr. Alle ændringer går gennem metoderne, som
 * håndhæver reglerne (plads, klasse, niveau, tohåndsvåben). Bruges på
 * serveren; klienten viser blot den kopi, den får tilsendt.
 */
export class Inventory {
  copper: number;
  readonly bag: Array<ItemStack | null>;
  readonly equipment: Equipment;
  readonly keys: ItemId[];
  /** Monterede ekstra rygsække. */
  readonly bags: ItemId[];
  /** Sekunder faklen i venstre hånd kan brænde endnu (0 uden fakkel). */
  torch: number;
  /** Kvalitet, mester og navn på det, man har på. */
  readonly made: EquipmentMade;
  readonly pouch: Pouch;

  constructor(
    data: InventoryData,
    readonly model: CharacterModel,
  ) {
    const clean = sanitizeInventory(data, model);
    this.copper = clean.copper;
    this.bag = clean.bag;
    this.equipment = clean.equipment;
    this.keys = clean.keys;
    this.bags = clean.bags;
    this.torch = clean.torch ?? 0;
    this.made = clean.made ?? {};
    this.pouch = clean.pouch ?? {};
  }

  toJSON(): InventoryData {
    return {
      copper: this.copper,
      bag: this.bag.map((s) => (s ? { ...s } : null)),
      equipment: { ...this.equipment },
      keys: [...this.keys],
      bags: [...this.bags],
      ...(isTorch(this.equipment.offHand) ? { torch: this.torch } : {}),
      ...(Object.keys(this.made).length > 0 ? { made: { ...this.made } } : {}),
      ...(Object.keys(this.pouch).length > 0 ? { pouch: { ...this.pouch } } : {}),
    };
  }

  stats(): ItemStats {
    return gearStats(this.equipment, this.made);
  }

  addCopper(amount: number) {
    this.copper = Math.min(MAX_COPPER, this.copper + Math.max(0, Math.floor(amount)));
  }

  hasKey(id: ItemId): boolean {
    return this.keys.includes(id);
  }

  count(id: ItemId): number {
    return this.bag.reduce((sum, s) => sum + (s?.id === id ? s.n : 0), 0);
  }

  material(id: string): number {
    return this.pouch[id as MaterialId] ?? 0;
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
      if (s?.id === id && s.n < def.stack && s.burn === undefined && !s.made) {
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

  /** Lægger en stak i tasken, som den er. Returnerer, hvor mange der ikke var plads til. */
  put(stack: ItemStack): number {
    if (stack.burn === undefined && !stack.made) return this.add(stack.id, stack.n);
    // Mad og bryg af samme hånd og samme kvalitet stables.
    let left = stack.n;
    const max = stack.burn === undefined ? ITEMS[stack.id]!.stack : 1;
    for (const s of this.bag) {
      if (left === 0) return 0;
      if (!s || s.n >= max || !sameStack(s, stack)) continue;
      const put = Math.min(left, max - s.n);
      s.n += put;
      left -= put;
    }
    if (left === 0) return 0;
    const i = this.emptySlots()[0];
    if (i === undefined) return left;
    this.bag[i] = { ...stack, n: left };
    return 0;
  }

  /** Hvor mange tasken har, der er helt som `like`. */
  countLike(like: Omit<ItemStack, "n">): number {
    return this.bag.reduce((sum, s) => sum + (s && sameStack(s, like) ? s.n : 0), 0);
  }

  /** Fjerner `stack.n` ting, der er helt som `stack`. Returnerer, om der var nok. */
  removeLike(stack: ItemStack): boolean {
    if (this.countLike(stack) < stack.n) return false;
    let left = stack.n;
    for (let i = this.bag.length - 1; i >= 0 && left > 0; i--) {
      const s = this.bag[i];
      if (s && sameStack(s, stack)) left -= this.take(i, left)!.n;
    }
    return true;
  }

  /** Er der plads til alle disse genstande? */
  fits(items: readonly ItemStack[]): boolean {
    const copy = new Inventory(this.toJSON(), this.model);
    return items.every((s) => copy.put(s) === 0);
  }

  /** Fjerner `n` fra en plads i tasken. */
  take(index: number, n = 1): ItemStack | null {
    const s = this.bag[index];
    if (!s || n < 1) return null;
    const taken = Math.min(n, s.n);
    s.n -= taken;
    if (s.n === 0) this.bag[index] = null;
    return { ...s, n: taken };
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
    const placed = equipTarget(stack.id, this.equipment, target);
    if (!placed) return "slot";
    // Det der skal af: det der sidder i pladsen, og evt. den anden hånd.
    const { slot, off } = placed;

    // Pladsen genstanden kommer fra, bliver ledig (kun hvis hele stakken tages, fx én af flere fakler).
    const whole = stack.n === 1;
    const free = [...(whole ? [index] : []), ...this.emptySlots()];
    // Fremmanede ting forsvinder i stedet for at komme i tasken.
    const toBag = off.filter((s) => !ITEMS[this.equipment[s]!]!.conjured);
    if (toBag.length > free.length) return "full";
    const { burn, made } = stack;
    if (whole) this.bag[index] = null;
    else stack.n -= 1;
    let k = 0;
    for (const s of off) {
      if (!ITEMS[this.equipment[s]!]!.conjured) this.bag[free[k++]!] = this.stackOf(s);
      delete this.equipment[s];
    }
    this.equipment[slot] = stack.id;
    if (made) this.made[slot] = made;
    if (slot === "offHand") this.torch = def.burn ? (burn ?? def.burn) : 0;
    return null;
  }

  /** Det der sidder i en plads, som det lægges i tasken (en brugt fakkel husker sin brændetid). */
  private stackOf(slot: EquipSlot): ItemStack {
    const id = this.equipment[slot]!;
    const full = ITEMS[id]!.burn;
    const made = this.made[slot];
    delete this.made[slot];
    if (slot === "offHand" && full) {
      const left = this.torch;
      this.torch = 0;
      if (left < full) return { id, n: 1, burn: left };
    }
    return { id, n: 1, ...(made ? { made } : {}) };
  }

  /**
   * Fremmaner en genstand (fx en magisk fakkel) i dens plads. Det der sad der, lægges i
   * tasken (en anden fremmanet ting forsvinder). En stav i højre hånd må blive siddende.
   */
  conjure(id: ItemId): InventoryProblem | null {
    const def = ITEMS[id];
    if (!def?.conjured || !def.slot) return "invalid";
    const slot = slotsFor(def.slot)[0]!;
    const off: EquipSlot[] = [];
    if (this.equipment[slot]) off.push(slot);
    const main = this.equipment.mainHand;
    if (slot === "offHand" && main && ITEMS[main]!.twoHanded && !fitsBesideTwoHanded(id, main)) off.push("mainHand");
    const toBag = off.filter((s) => !ITEMS[this.equipment[s]!]!.conjured);
    const free = this.emptySlots();
    if (toBag.length > free.length) return "full";
    let k = 0;
    for (const s of off) {
      if (!ITEMS[this.equipment[s]!]!.conjured) this.bag[free[k++]!] = this.stackOf(s);
      delete this.equipment[s];
    }
    this.equipment[slot] = id;
    if (def.burn) this.torch = def.burn;
    return null;
  }

  /**
   * Lader faklen i venstre hånd brænde `dt` sekunder. Returnerer id'et på en fakkel,
   * der lige er brændt ud (og nu er væk), ellers null.
   */
  burnTorch(dt: number): ItemId | null {
    const id = this.equipment.offHand;
    if (!isTorch(id)) return null;
    this.torch -= dt;
    if (this.torch > 0) return null;
    this.torch = 0;
    delete this.equipment.offHand;
    return id!;
  }

  /** Giver faklen i hånden mere brændetid (højst MAX_TORCH_BURN). Falsk uden en fakkel, der kan få det. */
  fuelTorch(seconds: number): boolean {
    const id = this.equipment.offHand;
    if (!isTorch(id) || ITEMS[id!]!.conjured || this.torch >= MAX_TORCH_BURN) return false;
    this.torch = Math.min(MAX_TORCH_BURN, this.torch + seconds);
    return true;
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

  /** Tager en monteret rygsæk af med alt, hvad der ligger i den (til banken). */
  detachBag(n: number): { id: ItemId; contents: Array<ItemStack | null> } | null {
    const id = this.bags[n];
    if (!id) return null;
    const contents = this.bag.splice(bagCapacity(this.bags.slice(0, n)), ITEMS[id]!.bagSlots!);
    this.bags.splice(n, 1);
    return { id, contents };
  }

  /** Monterer en rygsæk med det, der ligger i den. */
  attachBag(id: ItemId, contents: ReadonlyArray<ItemStack | null>): InventoryProblem | null {
    if (ITEMS[id]?.kind !== "bag") return "invalid";
    if (this.bags.length >= MAX_EXTRA_BAGS) return "bags";
    this.bags.push(id);
    for (let i = 0; i < ITEMS[id]!.bagSlots!; i++) this.bag.push(contents[i] ?? null);
    return null;
  }

  /** Tager udstyr af og lægger det i tasken (på `toIndex`, hvis den er tom). */
  unequip(slot: EquipSlot, toIndex?: number): InventoryProblem | null {
    const id = this.equipment[slot];
    if (!id) return "invalid";
    // En fremmanet ting forsvinder, når den tages af.
    if (ITEMS[id]!.conjured) {
      delete this.equipment[slot];
      if (slot === "offHand") this.torch = 0;
      return null;
    }
    const target = toIndex !== undefined && this.bag[toIndex] === null ? toIndex : this.emptySlots()[0];
    if (target === undefined) return "full";
    this.bag[target] = this.stackOf(slot);
    delete this.equipment[slot];
    return null;
  }

  /** Flytter en plads i tasken: slår stakke sammen eller bytter. */
  move(from: number, to: number): InventoryProblem | null {
    if (!this.validIndex(from) || !this.validIndex(to) || from === to) return "invalid";
    const a = this.bag[from];
    const b = this.bag[to] ?? null;
    if (!a) return "invalid";
    if (b && a.burn === undefined && sameStack(a, b)) {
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

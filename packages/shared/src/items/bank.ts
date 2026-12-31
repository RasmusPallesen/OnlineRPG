import type { ItemStack } from "./inventory";
import { MAX_COPPER, MAX_EXTRA_BAGS, sameStack, sanitizeStack, sanitizeStacks, type Inventory } from "./inventory";
import { ITEMS } from "./items";

/** Pladser i bankboksen. En fyldt taske bruger én plads. */
export const BANK_SIZE = 60;

/** En plads i boksen: en stak, eller en taske med det, der ligger i den. */
export interface BankSlot extends ItemStack {
  /** Kun fyldte tasker: indholdet, plads for plads. */
  contents?: Array<ItemStack | null>;
}

/** Kontoens bankboks, som den gemmes og sendes. Alle kontoens figurer deler den. */
export interface BankData {
  /** Mønter i kobber. */
  copper: number;
  slots: Array<BankSlot | null>;
}

export type BankProblem = "invalid" | "bankFull" | "bagFull" | "bags" | "bank" | "purse" | "vault" | "purseFull";

export const BANK_PROBLEM_TEXT: Record<BankProblem, string> = {
  invalid: "Det kan du ikke.",
  bankFull: "Din bankboks er fuld.",
  bagFull: "Din taske er fuld.",
  bags: `Du bærer allerede ${MAX_EXTRA_BAGS} rygsække. Sæt en af dem i banken først, eller tag tingene ud én for én.`,
  bank: "Så mange penge står der ikke i banken.",
  purse: "Så mange penge har du ikke på dig.",
  vault: "Banken kan ikke tage imod flere mønter.",
  purseFull: "Din pung kan ikke rumme flere mønter.",
};

/** Klient → server. `npc` er bankøren, man står hos. */
export type BankAction = { npc: string } & (
  | { op: "open" }
  | { op: "close" }
  /** Læg en stak (eller `n` af den) fra tasken i boksen; `to` er en bestemt plads. */
  | { op: "put"; i: number; n?: number; to?: number }
  /** Tag en stak (eller `n` af den) ud; `inner` er pladsen i en fyldt taske, og `to` en bestemt plads i ens egen taske. */
  | { op: "take"; i: number; n?: number; inner?: number; to?: number }
  | { op: "move"; from: number; to: number }
  /** Sæt en monteret rygsæk i boksen med alt, hvad der er i den. */
  | { op: "putBag"; bag: number }
  /** Tag en fyldt taske ud og på ryggen igen. */
  | { op: "takeBag"; i: number }
  | { op: "deposit"; copper: number }
  | { op: "withdraw"; copper: number }
);

/** En handling, som den kommer fra klienten: intet i den er tjekket. */
export type BankRequest = Partial<Record<string, unknown>>;

/** Server → klient: boksen, man har åben, eller null, når den er lukket. */
export interface BankSnapshot extends BankData {
  npc: string;
}

function sanitizeSlot(raw: unknown): BankSlot | null {
  const stack = sanitizeStack(raw);
  const def = stack && ITEMS[stack.id]!;
  const contents = (raw as Partial<BankSlot> | null)?.contents;
  if (!stack || def!.kind !== "bag" || !Array.isArray(contents)) return stack;
  return packed({ ...stack, n: 1, contents: sanitizeStacks(contents, def!.bagSlots!) });
}

/** En taske, der er tømt, er en almindelig taske igen. */
function packed(slot: BankSlot): BankSlot {
  if (!slot.contents || slot.contents.some(Boolean)) return slot;
  const { contents: _empty, ...plain } = slot;
  return plain;
}

export function sanitizeBank(raw: unknown): BankData {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<BankData>;
  return {
    copper: Number.isInteger(r.copper) ? Math.min(Math.max(r.copper!, 0), MAX_COPPER) : 0,
    slots: Array.from({ length: BANK_SIZE }, (_, i) => sanitizeSlot(Array.isArray(r.slots) ? r.slots[i] : null)),
  };
}

const stackMax = (s: ItemStack) => (s.burn === undefined ? ITEMS[s.id]!.stack : 1);
const isIndex = (i: unknown, length: number): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < length;
const amount = (n: unknown, max: number): number | null => (n === undefined ? max : Number.isInteger(n) && (n as number) >= 1 ? Math.min(n as number, max) : null);

/**
 * Kontoens bankboks. Alt, der flyttes, går mellem boksen og en figurs taske i ét skridt: enten sker hele flytningen, eller
 * også sker der intet. Nøgler og materialepungen hører til figuren og kan ikke sættes ind.
 */
export class Bank {
  copper: number;
  readonly slots: Array<BankSlot | null>;

  constructor(raw?: unknown) {
    const clean = sanitizeBank(raw);
    this.copper = clean.copper;
    this.slots = clean.slots;
  }

  toJSON(): BankData {
    const copy = (s: ItemStack | null) => (s ? { ...s } : null);
    return { copper: this.copper, slots: this.slots.map((s) => (s?.contents ? { ...s, contents: s.contents.map(copy) } : copy(s))) };
  }

  /** Udfører en handling fra klienten. Alt i den er ukontrolleret. */
  act(inv: Inventory, a: BankRequest): BankProblem | null {
    switch (a.op) {
      case "put":
        return this.put(inv, a.i, a.n, a.to);
      case "take":
        return this.take(inv, a.i, a.n, a.inner, a.to);
      case "move":
        return this.move(a.from, a.to);
      case "putBag":
        return this.putBag(inv, a.bag);
      case "takeBag":
        return this.takeBag(inv, a.i);
      case "deposit":
        return this.coins(inv, a.copper, 1);
      case "withdraw":
        return this.coins(inv, a.copper, -1);
      default:
        return "invalid";
    }
  }

  /** Er der ikke plads til hele stakken, sættes så meget ind, som der er plads til. */
  private put(inv: Inventory, i: unknown, count: unknown, to: unknown): BankProblem | null {
    const stack = inv.validIndex(i) ? inv.bag[i] : null;
    const n = stack && amount(count, stack.n);
    if (!stack || !n) return "invalid";
    const left = this.store({ ...stack, n }, isIndex(to, BANK_SIZE) ? to : undefined);
    if (left === n) return "bankFull";
    inv.take(i as number, n - left);
    return null;
  }

  /** Lægger en stak i boksen: oven i ens stakke først, så på en tom plads. Returnerer, hvor mange der ikke var plads til. */
  private store(stack: ItemStack, to?: number): number {
    let left = stack.n;
    const max = stackMax(stack);
    const fill = (i: number) => {
      const s = this.slots[i];
      if (left === 0 || (s && (s.contents || s.n >= max || !sameStack(s, stack)))) return;
      const put = Math.min(left, max - (s?.n ?? 0));
      this.slots[i] = { ...stack, n: (s?.n ?? 0) + put };
      left -= put;
    };
    if (to !== undefined) fill(to);
    for (let i = 0; i < BANK_SIZE; i++) if (this.slots[i]) fill(i);
    for (let i = 0; i < BANK_SIZE; i++) if (!this.slots[i]) fill(i);
    return left;
  }

  private take(inv: Inventory, i: unknown, count: unknown, inner: unknown, to: unknown): BankProblem | null {
    const slot = isIndex(i, BANK_SIZE) ? this.slots[i] : null;
    if (!slot) return "invalid";
    // En fyldt taske kan ikke ligge i en taske: den tages på ryggen.
    if (slot.contents && inner === undefined) return this.takeBag(inv, i);
    const from: Array<ItemStack | null> = inner === undefined ? this.slots : (slot.contents ?? []);
    const at = (inner === undefined ? i : inner) as number;
    const stack = isIndex(at, from.length) ? from[at] : null;
    const n = stack && amount(count, stack.n);
    if (!stack || !n) return "invalid";
    let left = 0;
    if (inv.validIndex(to) && !inv.bag[to]) inv.bag[to] = { ...stack, n };
    else left = inv.put({ ...stack, n });
    if (left === n) return "bagFull";
    from[at] = stack.n - (n - left) > 0 ? { ...stack, n: stack.n - (n - left) } : null;
    if (inner !== undefined) this.slots[i as number] = packed(slot);
    return null;
  }

  private move(from: unknown, to: unknown): BankProblem | null {
    if (!isIndex(from, BANK_SIZE) || !isIndex(to, BANK_SIZE) || from === to || !this.slots[from]) return "invalid";
    const a = this.slots[from]!;
    const b = this.slots[to] ?? null;
    if (b && !a.contents && !b.contents && sameStack(a, b) && b.n < stackMax(b)) {
      const put = Math.min(stackMax(b) - b.n, a.n);
      this.slots[to] = { ...b, n: b.n + put };
      this.slots[from] = a.n > put ? { ...a, n: a.n - put } : null;
      return null;
    }
    this.slots[from] = b;
    this.slots[to] = a;
    return null;
  }

  private putBag(inv: Inventory, n: unknown): BankProblem | null {
    if (!isIndex(n, inv.bags.length)) return "invalid";
    const free = this.slots.findIndex((s) => !s);
    if (free < 0) return "bankFull";
    this.slots[free] = packed({ n: 1, ...inv.detachBag(n)! });
    return null;
  }

  private takeBag(inv: Inventory, i: unknown): BankProblem | null {
    const slot = isIndex(i, BANK_SIZE) ? this.slots[i] : null;
    if (!slot || ITEMS[slot.id]!.kind !== "bag") return "invalid";
    const problem = inv.attachBag(slot.id, slot.contents ?? []);
    if (problem) return problem === "bags" ? "bags" : "invalid";
    this.slots[i as number] = null;
    return null;
  }

  private coins(inv: Inventory, copper: unknown, dir: 1 | -1): BankProblem | null {
    if (!Number.isInteger(copper) || (copper as number) < 1) return "invalid";
    const c = copper as number;
    if (dir > 0 && c > inv.copper) return "purse";
    if (dir < 0 && c > this.copper) return "bank";
    if (dir > 0 && this.copper + c > MAX_COPPER) return "vault";
    if (dir < 0 && inv.copper + c > MAX_COPPER) return "purseFull";
    this.copper += dir * c;
    inv.copper -= dir * c;
    return null;
  }
}

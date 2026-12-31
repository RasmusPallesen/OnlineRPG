import { Inventory, MAX_COPPER, isItemId, sameStack, type ItemStack, type TradeSide, type TradeSnapshot } from "@onlinerpg/shared";

/** Hvor tæt to spillere skal stå for at handle (meter). */
export const TRADE_RANGE = 15;
/** Hvor længe en invitation til at handle gælder (ms). */
export const TRADE_INVITE_MS = 30_000;
/** Flest forskellige stakke i ét tilbud. */
export const TRADE_MAX_STACKS = 12;

/** Det handlen skal bruge at vide om en spiller (PlayerEntity opfylder det). */
export interface Trader {
  id: string;
  inventory: Inventory;
  state: { name: string; dead: boolean };
  body: { state: { x: number; y: number; z: number } };
}

export interface TradeIO {
  player(id: string): Trader | undefined;
  /** Sender ens handel (eller null, når den er slut). */
  send(id: string, snapshot: TradeSnapshot | null): void;
  /** Tasken er ændret: send den til klienten og lad figuren gemme. */
  inventoryChanged(id: string): void;
  notice(id: string, text: string): void;
}

interface Offer {
  items: ItemStack[];
  copper: number;
  accepted: boolean;
}

interface Session {
  /** Den, der bad om handlen. */
  a: string;
  b: string;
  phase: "invite" | "open";
  expires: number;
  offers: Record<string, Offer>;
}

const emptyOffer = (): Offer => ({ items: [], copper: 0, accepted: false });

/**
 * Handel mellem to spillere i samme zone. Begge lægger udstyr og penge ud og trykker "Accepter";
 * ændres et tilbud, nulstilles begge accepter. Først når begge har accepteret, bytter tingene plads, alt
 * eller intet: plads i tasken, penge og at tingene stadig findes tjekkes lige før.
 */
export class Trades {
  private readonly byPlayer = new Map<string, Session>();

  constructor(
    private readonly io: TradeIO,
    private readonly now: () => number = Date.now,
  ) {}

  /** Har spilleren en handel i gang (eller en invitation)? */
  has(id: string): boolean {
    return this.byPlayer.has(id);
  }

  /** Bed en anden spiller om at handle. Returnerer en fejltekst, hvis det ikke lykkedes. */
  request(from: string, to: string): string | null {
    const a = this.io.player(from);
    const b = this.io.player(to);
    if (!a) return "Du er ikke i verden.";
    if (!b || from === to) return "Den spiller findes ikke her.";
    if (a.state.dead || b.state.dead) return "Man kan ikke handle, når en af jer er død.";
    if (this.byPlayer.has(from)) return "Du handler allerede.";
    if (this.byPlayer.has(to)) return `${b.state.name} er optaget af en anden handel.`;
    if (!this.near(a, b)) return `${b.state.name} står for langt væk.`;
    const session: Session = { a: from, b: to, phase: "invite", expires: this.now() + TRADE_INVITE_MS, offers: { [from]: emptyOffer(), [to]: emptyOffer() } };
    this.byPlayer.set(from, session);
    this.byPlayer.set(to, session);
    this.io.notice(to, `${a.state.name} vil handle med dig.`);
    this.push(session);
    return null;
  }

  /** Den inviterede siger ja: handelsvinduet åbner for begge. */
  accept(id: string): string | null {
    const s = this.byPlayer.get(id);
    if (!s || s.phase !== "invite" || s.b !== id) return "Der er ingen invitation.";
    s.phase = "open";
    this.push(s);
    return null;
  }

  /** Afviser en invitation eller afbryder en handel. */
  cancel(id: string, reason?: string): void {
    const s = this.byPlayer.get(id);
    if (!s) return;
    const me = this.io.player(id)?.state.name ?? "Spilleren";
    const other = s.a === id ? s.b : s.a;
    this.end(s);
    this.io.notice(other, reason ?? (s.phase === "invite" ? (s.b === id ? `${me} afviste handlen.` : `${me} trak invitationen tilbage.`) : `${me} afbrød handlen.`));
  }

  /** Sæt hele ens tilbud (erstatter det gamle). */
  offer(id: string, items: unknown, copper: unknown): string | null {
    const s = this.byPlayer.get(id);
    const me = this.io.player(id);
    if (!s || s.phase !== "open" || !me) return "Der er ingen åben handel.";
    // Det, spilleren sender, peger kun på noget i tasken; kvalitet, mester og navn læses af den rigtige stak.
    const list: ItemStack[] = [];
    for (const x of Array.isArray(items) ? items.slice(0, TRADE_MAX_STACKS * 3) : []) {
      const stack = x as Partial<ItemStack> | null;
      if (!stack || !isItemId(stack.id) || !Number.isInteger(stack.n) || (stack.n as number) < 1) continue;
      const mine = me.inventory.bag.find((s) => s && sameStack(s, stack as ItemStack));
      if (!mine) continue;
      const have = me.inventory.countLike(mine);
      const old = list.find((s) => sameStack(s, mine));
      if (old) old.n = Math.min(old.n + (stack.n as number), have);
      else list.push({ ...mine, n: Math.min(stack.n as number, have) });
    }
    const g = typeof copper === "number" && Number.isFinite(copper) ? Math.min(Math.max(Math.floor(copper), 0), me.inventory.copper) : 0;
    s.offers[id] = { items: list.slice(0, TRADE_MAX_STACKS), copper: g, accepted: false };
    s.offers[s.a === id ? s.b : s.a]!.accepted = false;
    this.push(s);
    return null;
  }

  /** Accepter (eller træk accepten tilbage). Når begge har accepteret, gennemføres handlen. */
  confirm(id: string, on: boolean): string | null {
    const s = this.byPlayer.get(id);
    if (!s || s.phase !== "open") return "Der er ingen åben handel.";
    s.offers[id]!.accepted = on;
    if (on && s.offers[s.a]!.accepted && s.offers[s.b]!.accepted) return this.complete(s);
    this.push(s);
    return null;
  }

  /** En spiller forlod zonen eller døde: handlen afbrydes. */
  playerGone(id: string) {
    if (this.byPlayer.has(id)) this.cancel(id, "Handlen blev afbrudt.");
  }

  /** Kaldes jævnligt: gamle invitationer udløber, og er parterne for langt fra hinanden, afbrydes handlen. */
  tick() {
    for (const s of new Set(this.byPlayer.values())) {
      const a = this.io.player(s.a);
      const b = this.io.player(s.b);
      if (!a || !b) this.cancel(s.a, "Handlen blev afbrudt.");
      else if (s.phase === "invite" && this.now() >= s.expires) {
        this.end(s);
        this.io.notice(s.a, `${b.state.name} svarede ikke.`);
      } else if (a.state.dead || b.state.dead || !this.near(a, b, 2)) this.cancel(s.a, "Handlen blev afbrudt (for langt væk).");
    }
  }

  private near(a: Trader, b: Trader, factor = 1): boolean {
    const p = a.body.state;
    const q = b.body.state;
    return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= TRADE_RANGE * factor;
  }

  private end(s: Session) {
    this.byPlayer.delete(s.a);
    this.byPlayer.delete(s.b);
    this.io.send(s.a, null);
    this.io.send(s.b, null);
  }

  private snapshot(s: Session, id: string): TradeSnapshot {
    const other = s.a === id ? s.b : s.a;
    const side = (who: string): TradeSide => ({ items: s.offers[who]!.items.map((x) => ({ ...x })), copper: s.offers[who]!.copper, accepted: s.offers[who]!.accepted });
    return {
      withId: other,
      withName: this.io.player(other)?.state.name ?? "?",
      phase: s.phase === "open" ? "open" : s.a === id ? "invited" : "incoming",
      mine: side(id),
      theirs: side(other),
    };
  }

  private push(s: Session) {
    this.io.send(s.a, this.snapshot(s, s.a));
    this.io.send(s.b, this.snapshot(s, s.b));
  }

  /** Bytter tingene, hvis det går op for begge; ellers nulstilles accepterne med en forklaring. */
  private complete(s: Session): string | null {
    const a = this.io.player(s.a);
    const b = this.io.player(s.b);
    if (!a || !b) {
      this.end(s);
      return "Handlen blev afbrudt.";
    }
    const fail = (text: string) => {
      s.offers[s.a]!.accepted = false;
      s.offers[s.b]!.accepted = false;
      this.io.notice(s.a, text);
      this.io.notice(s.b, text);
      this.push(s);
      return text;
    };
    if (a.state.dead || b.state.dead) return fail("Man kan ikke handle, når en af jer er død.");
    if (!this.near(a, b, 2)) return fail("I står for langt fra hinanden.");
    const oa = s.offers[s.a]!;
    const ob = s.offers[s.b]!;
    // Prøv hele bytningen på kopier først.
    const ca = new Inventory(a.inventory.toJSON(), a.inventory.model);
    const cb = new Inventory(b.inventory.toJSON(), b.inventory.model);
    for (const x of oa.items) if (!ca.removeLike(x)) return fail(`${a.state.name} har ikke længere det, der er lagt ud.`);
    for (const x of ob.items) if (!cb.removeLike(x)) return fail(`${b.state.name} har ikke længere det, der er lagt ud.`);
    if (ca.copper < oa.copper) return fail(`${a.state.name} har ikke pengene.`);
    if (cb.copper < ob.copper) return fail(`${b.state.name} har ikke pengene.`);
    for (const x of oa.items) if (cb.put(x) > 0) return fail(`${b.state.name}s taske er for fuld.`);
    for (const x of ob.items) if (ca.put(x) > 0) return fail(`${a.state.name}s taske er for fuld.`);
    if (ca.copper - oa.copper + ob.copper > MAX_COPPER || cb.copper - ob.copper + oa.copper > MAX_COPPER) return fail("Der er for mange penge i spil.");
    // Det går op: gør det samme på de rigtige.
    for (const x of oa.items) a.inventory.removeLike(x);
    for (const x of ob.items) b.inventory.removeLike(x);
    for (const x of oa.items) b.inventory.put(x);
    for (const x of ob.items) a.inventory.put(x);
    a.inventory.copper += ob.copper - oa.copper;
    b.inventory.copper += oa.copper - ob.copper;
    this.end(s);
    this.io.notice(s.a, `Handlen med ${b.state.name} er gennemført.`);
    this.io.notice(s.b, `Handlen med ${a.state.name} er gennemført.`);
    this.io.inventoryChanged(s.a);
    this.io.inventoryChanged(s.b);
    return null;
  }
}

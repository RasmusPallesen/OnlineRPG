import { BANK_PROBLEM_TEXT, Bank, type BankData, type BankRequest, type Inventory } from "@onlinerpg/shared";
import type { CharacterProgress, Store } from "../data/store";

/** En figur, der skal gemmes, og kontoen, den hører til. */
export interface SaveUnit {
  accountId: number;
  progress: CharacterProgress;
}

interface Entry {
  loading: Promise<void>;
  /** Null, til boksen er hentet. */
  bank: Bank | null;
  /** Dem, der har boksen åben, og hvordan de får den at se. */
  watchers: Map<string, (data: BankData) => void>;
}

/** Databasen svarede, men afviste tallene (i modsætning til en tabt forbindelse). */
const isDataError = (err: unknown) => /^2[23]/.test(String((err as { code?: unknown } | null)?.code ?? ""));

/**
 * Kontienes bankbokse (6.167). Boksen deles af alle kontoens figurer, som kan være i spillet samtidig og i hver sin zone,
 * så der er kun ét eksemplar af den i hukommelsen.
 *
 * Alle figurer gemmes også herigennem. En ting, der flyttes mellem en taske og boksen, skal gemmes begge steder på én
 * gang, og en ældre udgave af tasken må aldrig nå databasen efter en nyere; ellers kunne ting fordobles eller forsvinde,
 * hvis serveren gik ned. Derfor skrives der én transaktion ad gangen, og det, der ikke kunne gemmes, bliver i køen.
 */
export class BankService {
  private readonly entries = new Map<number, Entry>();
  private readonly unsaved = new Map<number, SaveUnit>();
  private readonly unsavedBanks = new Map<number, BankData>();
  private readonly writingBanks = new Set<number>();
  private queued: Promise<void> | null = null;
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly store: Store) {}

  /** Åbner kontoens boks for `key`. `watch` kaldes nu og hver gang boksen ændres, til den lukkes igen. */
  async open(accountId: number, key: string, watch: (data: BankData) => void): Promise<void> {
    let entry = this.entries.get(accountId);
    if (!entry) {
      const fresh: Entry = { bank: null, watchers: new Map(), loading: Promise.resolve() };
      fresh.loading = this.store.loadBank(accountId).then((raw) => void (fresh.bank = new Bank(raw)));
      this.entries.set(accountId, (entry = fresh));
    }
    entry.watchers.set(key, watch);
    try {
      await entry.loading;
    } catch (err) {
      if (this.entries.get(accountId) === entry) this.entries.delete(accountId);
      throw err;
    }
    if (entry.watchers.get(key) === watch) watch(entry.bank!.toJSON());
    else this.evict(accountId);
  }

  close(accountId: number, key: string) {
    if (this.entries.get(accountId)?.watchers.delete(key)) this.evict(accountId);
  }

  isOpen(accountId: number, key: string): boolean {
    return !!this.entries.get(accountId)?.watchers.has(key);
  }

  /** Flytter noget mellem boksen og figurens taske og gemmer begge dele. Returnerer en fejltekst, hvis det ikke gik. */
  act(accountId: number, key: string, action: BankRequest, inventory: Inventory, unit: () => SaveUnit): string | null {
    const entry = this.entries.get(accountId);
    if (!entry?.bank || !entry.watchers.has(key)) return "Banken er ikke åben.";
    const problem = entry.bank.act(inventory, action);
    if (problem) return BANK_PROBLEM_TEXT[problem];
    // Begge øjebliksbilleder tages, før noget andet kan nå at ændre dem.
    this.unsavedBanks.set(accountId, entry.bank.toJSON());
    void this.save([unit()]);
    for (const watch of entry.watchers.values()) watch(entry.bank.toJSON());
    return null;
  }

  /** Gemmer figurerne (og det, der ikke lykkedes sidst). Afviser aldrig: fejl skrives i loggen og prøves igen næste gang. */
  save(units: readonly SaveUnit[]): Promise<void> {
    for (const u of units) this.unsaved.set(u.progress.id, u);
    return this.flush();
  }

  /** Alt, der er sat i kø, er forsøgt gemt. */
  settled(): Promise<void> {
    return this.flush();
  }

  /** Er figurens seneste tilstand i databasen? Ellers må den ikke hentes derfra. */
  async upToDate(characterId: number): Promise<boolean> {
    await this.flush();
    return !this.unsaved.has(characterId);
  }

  private flush(): Promise<void> {
    if (!this.queued) {
      this.queued = this.tail.then(() => {
        this.queued = null;
        return this.write();
      });
      this.tail = this.queued;
    }
    return this.queued;
  }

  private async write(): Promise<void> {
    if (this.unsaved.size === 0 && this.unsavedBanks.size === 0) return;
    const units = [...this.unsaved.values()];
    const banks = [...this.unsavedBanks].map(([accountId, data]) => ({ accountId, data }));
    this.unsaved.clear();
    this.unsavedBanks.clear();
    for (const b of banks) this.writingBanks.add(b.accountId);
    const attempt = async (us: SaveUnit[], bs: typeof banks): Promise<unknown> => {
      try {
        await this.store.saveCharacters(us.map((u) => u.progress), bs);
        return null;
      } catch (err) {
        return err;
      }
    };
    const keep = (us: SaveUnit[], bs: typeof banks, err: unknown) => {
      console.error(`Kunne ikke gemme ${us.length} figur(er) og ${bs.length} bankboks(e):`, err);
      // Er der kommet noget nyere i mellemtiden, gælder det.
      for (const u of us) if (!this.unsaved.has(u.progress.id)) this.unsaved.set(u.progress.id, u);
      for (const b of bs) if (!this.unsavedBanks.has(b.accountId)) this.unsavedBanks.set(b.accountId, b.data);
    };
    const err = await attempt(units, banks);
    const accounts = new Set([...units, ...banks].map((x) => x.accountId));
    if (err && isDataError(err) && accounts.size > 1) {
      // Én ugyldig række må ikke holde de andre konti tilbage.
      for (const id of accounts) {
        const us = units.filter((u) => u.accountId === id);
        const bs = banks.filter((b) => b.accountId === id);
        const own = await attempt(us, bs);
        if (own) keep(us, bs, own);
      }
    } else if (err) keep(units, banks, err);
    for (const b of banks) this.writingBanks.delete(b.accountId);
    for (const b of banks) this.evict(b.accountId);
  }

  /** Ingen har boksen åben, og den er gemt: næste gang hentes den fra databasen. */
  private evict(accountId: number) {
    const entry = this.entries.get(accountId);
    if (entry?.bank && entry.watchers.size === 0 && !this.unsavedBanks.has(accountId) && !this.writingBanks.has(accountId)) this.entries.delete(accountId);
  }
}

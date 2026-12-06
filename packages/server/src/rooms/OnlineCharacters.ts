/** Hvor længe vi venter på, at en smidt-ud session har gemt, før vi tager over alligevel. */
const KICK_TIMEOUT_MS = 10_000;

interface Entry {
  kick: () => void;
  released: Promise<void>;
}

export interface CharacterClaim {
  /** Kaldes, når figuren er gemt og har forladt spillet. */
  release(): void;
}

/**
 * Holder styr på, hvilke figurer der er i spillet i denne serverproces, så
 * samme figur aldrig er logget ind to gange. Logger en figur ind igen
 * (fx fra en anden fane), smides den gamle forbindelse ud, og den nye venter,
 * til den gamle har gemt sin position.
 */
export class OnlineCharacters {
  private readonly entries = new Map<number, Entry>();

  isOnline(characterId: number): boolean {
    return this.entries.has(characterId);
  }

  get count(): number {
    return this.entries.size;
  }

  /**
   * Reserverer en figur. Er den allerede i spillet, kaldes den gamle
   * `kick`, og der ventes, til den er frigivet.
   */
  async claim(characterId: number, kick: () => void): Promise<CharacterClaim> {
    for (let existing = this.entries.get(characterId); existing; existing = this.entries.get(characterId)) {
      existing.kick();
      const timedOut = await Promise.race([
        existing.released.then(() => false),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), KICK_TIMEOUT_MS).unref?.()),
      ]);
      if (timedOut && this.entries.get(characterId) === existing) this.entries.delete(characterId);
    }

    let resolve!: () => void;
    const entry: Entry = { kick, released: new Promise<void>((r) => (resolve = r)) };
    this.entries.set(characterId, entry);
    let done = false;
    return {
      release: () => {
        if (done) return;
        done = true;
        if (this.entries.get(characterId) === entry) this.entries.delete(characterId);
        resolve();
      },
    };
  }
}

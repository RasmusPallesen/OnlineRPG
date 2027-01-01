/** Tungt arbejde delt i bidder (generatorer, der holder pause med `yield`), så ét billede aldrig skal vente på det hele (6.179). */

/** Tid (ms) pr. billede til arbejdet i køen: mens man spiller, og mens indlæsningsskærmen dækker. */
const PLAY_MS = 4;
const HIDDEN_MS = 30;

/** Kører bidder til klokken er `until`. Returnerer sandt, når arbejdet er færdigt. */
export function runUntil(work: Generator<void, unknown>, until: number, now: () => number = () => performance.now()): boolean {
  do {
    if (work.next().done) return true;
  } while (now() < until);
  return false;
}

/** Kører arbejdet færdigt med det samme. */
export function finish<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

interface Job {
  work: Generator<void, unknown>;
  done: () => void;
  fail: (err: unknown) => void;
}

/** Én opgave ad gangen, i den rækkefølge de kom. */
export class SliceQueue {
  /** Ingen ser billedet: brug mere tid. */
  hurry = false;
  private readonly jobs: Job[] = [];

  add(work: Generator<void, unknown>): Promise<void> {
    return new Promise((done, fail) => void this.jobs.push({ work, done, fail }));
  }

  get busy(): boolean {
    return this.jobs.length > 0;
  }

  /** Kaldes én gang pr. billede. */
  run(now: () => number = () => performance.now()) {
    const until = now() + (this.hurry ? HIDDEN_MS : PLAY_MS);
    do {
      const job = this.jobs[0];
      if (!job) return;
      try {
        if (!runUntil(job.work, until, now)) return;
        job.done();
      } catch (err) {
        job.fail(err);
      }
      this.jobs.shift();
    } while (now() < until);
  }
}

/** Figurerne, der klædes på. Spillet kører køen for hvert billede. */
export const figureQueue = new SliceQueue();

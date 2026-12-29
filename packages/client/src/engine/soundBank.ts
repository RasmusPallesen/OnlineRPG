import { CUTS } from "./soundFiles";

/** Så længe (s) ventes der, før en fil, der ikke kunne hentes, prøves igen. */
const RETRY_S = 20;

/** Lydfilerne i public/sounds. De hentes først, når de skal høres. */
export class SoundBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly busy = new Set<string>();
  private readonly failed = new Map<string, number>();

  constructor(private readonly ctx: BaseAudioContext) {}

  /** Den færdige lyd, eller null, mens den hentes. */
  get(name: string): AudioBuffer | null {
    const ready = this.buffers.get(name);
    if (ready) return ready;
    const now = this.ctx.currentTime;
    if (this.busy.has(name) || now < (this.failed.get(name) ?? -1)) return null;
    this.busy.add(name);
    void this.load(name)
      .then((b) => this.buffers.set(name, b))
      .catch(() => this.failed.set(name, now + RETRY_S))
      .finally(() => this.busy.delete(name));
    return null;
  }

  /** Smider en stor løkke ud igen, når man ikke længere kan høre den. */
  drop(name: string) {
    this.buffers.delete(name);
  }

  private async load(name: string): Promise<AudioBuffer> {
    const res = await fetch(`/sounds/${name}.mp3`);
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return this.ctx.decodeAudioData(await res.arrayBuffer());
  }
}

/** En tilfældig udgave af et kald eller et fodtrin; `not` er den, der lige er brugt. */
export function pickCut(name: keyof typeof CUTS, not = -1): { index: number; start: number; length: number } {
  const cuts = CUTS[name];
  let index = Math.floor(Math.random() * cuts.length);
  if (index === not) index = (index + 1) % cuts.length;
  const [start, length] = cuts[index]!;
  return { index, start, length };
}

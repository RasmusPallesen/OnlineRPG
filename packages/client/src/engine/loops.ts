import type { SoundBank } from "./soundBank";
import { LOOPS, WEATHER_LOOPS } from "./soundFiles";

const LENGTHS = { ...LOOPS, ...WEATHER_LOOPS };
export type LoopFile = keyof typeof LENGTHS;

/** Så længe (s) står en løkke stille, før den smides ud. */
const KEEP_S = 25;
/** Så svag en løkke kan ingen høre. */
const SILENT = 0.0015;
/** Et stykke inde i filen, så mp3-formatets tomme begyndelse aldrig kommer med i løkken. */
const LOOP_IN = 0.2;

interface Loop {
  gain: GainNode;
  source: AudioBufferSourceNode | null;
  silent: number;
}

/** Sømløse løkker, der hentes, når de skal høres, toner over i hinanden og smides ud igen. */
export class LoopPlayer<Name extends LoopFile> {
  private readonly loops = new Map<Name, Loop>();

  /** `glide`: så længe (s) er en løkke om det meste af vejen til en ny styrke. */
  constructor(private readonly ctx: BaseAudioContext, private readonly bank: SoundBank, private readonly glide: number) {}

  /** Kaldes hvert billede for hver løkke med den ønskede styrke. */
  set(name: Name, volume: number, dt: number, out: AudioNode) {
    const ctx = this.ctx;
    let l = this.loops.get(name);
    if (volume < SILENT) {
      if (!l) return;
      l.gain.gain.setTargetAtTime(0, ctx.currentTime, this.glide);
      if ((l.silent += dt) < KEEP_S) return;
      l.source?.stop();
      l.gain.disconnect();
      this.loops.delete(name);
      this.bank.drop(name);
      return;
    }
    if (!l) {
      l = { gain: new GainNode(ctx, { gain: 0 }), source: null, silent: 0 };
      l.gain.connect(out);
      this.loops.set(name, l);
    }
    l.silent = 0;
    if (!l.source) {
      const buffer = this.bank.get(name);
      if (!buffer) return;
      const length = LENGTHS[name];
      l.source = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart: LOOP_IN, loopEnd: LOOP_IN + length });
      l.source.connect(l.gain);
      l.source.start(0, LOOP_IN + Math.random() * length);
    }
    l.gain.gain.setTargetAtTime(volume, ctx.currentTime, this.glide);
  }
}

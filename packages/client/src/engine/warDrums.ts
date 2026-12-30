import { WAR_DRUMS } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";
import { direction } from "./soundscape";

/** Så langt væk (m) kan trommerne lige netop høres, og styrken tæt på. */
const REACH = 1900;
const GAIN = 0.75;
/** Rytmerne: tid (s) og styrke for hvert slag. */
const RHYTHMS: ReadonlyArray<ReadonlyArray<readonly [at: number, force: number]>> = [
  [[0, 1], [0.95, 0.7], [1.9, 1], [2.85, 0.7], [3.8, 1]],
  [[0, 1], [0.3, 0.55], [1.5, 1], [1.8, 0.55], [3, 1], [3.3, 0.55], [4.5, 1]],
  [[0, 0.8], [0.55, 0.8], [1.1, 1], [2.8, 0.8], [3.35, 0.8], [3.9, 1]],
];

/** Hvor højt en tromme høres på afstanden `d` (0-1). */
export const drumLevel = (d: number) => Math.max(0, 1 - d / REACH) ** 1.6;

/** Et enkelt dybt slag, regnet ud i stedet for en fil. */
function thump(ctx: BaseAudioContext): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 1.3);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let phase = 0;
  let skin = 0;
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate;
    phase += (2 * Math.PI * (47 + 38 * Math.exp(-t * 22))) / ctx.sampleRate;
    skin += 0.12 * (Math.random() * 2 - 1 - skin);
    const attack = Math.min(1, t / 0.004);
    data[i] = attack * (0.8 * Math.sin(phase) * Math.exp(-t * 4.2) + 0.16 * Math.sin(phase * 2.3) * Math.exp(-t * 11) + 0.6 * skin * Math.exp(-t * 26)) * Math.min(1, (1.3 - t) / 0.2);
  }
  return buffer;
}

/** Orkernes trommer (6.142): om natten slår fortroppen, og somme tider svarer nogen bag skredet eller i Jernborgen. */
export class WarDrums {
  private ctx: BaseAudioContext | null = null;
  private hit: AudioBuffer | null = null;
  private wait = 6;

  update(ctx: BaseAudioContext, night: boolean, at: { x: number; y: number; z: number }, dt: number) {
    if (!night || (this.wait -= dt) > 0) return;
    this.wait = 28 + Math.random() * 45;
    const [camp, ...others] = WAR_DRUMS;
    const first = this.play(ctx, camp!, at, 0);
    // Svaret kommer fra den anden ende af dalen, når den første er færdig.
    if (Math.random() < 0.6) this.play(ctx, others[Math.floor(Math.random() * others.length)]!, at, first + 1.2 + Math.random() * 2);
  }

  /** Slår en rytme og returnerer dens længde (s). */
  private play(ctx: BaseAudioContext, from: { x: number; z: number }, at: { x: number; y: number; z: number }, delay: number): number {
    const rhythm = RHYTHMS[Math.floor(Math.random() * RHYTHMS.length)]!;
    const length = rhythm[rhythm.length - 1]![0] + 1.3;
    const level = drumLevel(Math.hypot(from.x - at.x, from.z - at.z)) * (audioSettings.getVolume() / 100) ** 1.5;
    if (level < 0.004) return length;
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.hit = thump(ctx);
    }
    const near = drumLevel(Math.hypot(from.x - at.x, from.z - at.z));
    const pan = direction(ctx, from.x, at.y, from.z);
    const dull = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 130 + 2600 * near ** 2, Q: 0.4 });
    dull.connect(pan).connect(ctx.destination);
    let left = rhythm.length;
    for (const [t, force] of rhythm) {
      const gain = new GainNode(ctx, { gain: GAIN * level * force * (0.9 + Math.random() * 0.2) });
      const source = new AudioBufferSourceNode(ctx, { buffer: this.hit!, playbackRate: 0.96 + Math.random() * 0.06 });
      source.connect(gain).connect(dull);
      source.onended = () => {
        if (--left === 0) pan.disconnect();
      };
      source.start(ctx.currentTime + 0.05 + delay + t + Math.random() * 0.02);
    }
    return length;
  }
}

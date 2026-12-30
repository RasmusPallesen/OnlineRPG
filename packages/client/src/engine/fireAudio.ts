import { audioSettings } from "../ui/audioSettings";
import { LoopPlayer } from "./loops";
import { SoundBank, pickCut } from "./soundBank";
import { direction } from "./soundscape";

/** Så langt væk (m) kan bålets knitren og et tramp høres. */
const REACH = 26;
const NOISE_REACH = 45;
const LOOP_GAIN = 0.55;
const NOISES = { flare: { file: "fire_flare", gain: 0.6 }, stamp: { file: "fire_stamp", gain: 0.75 } } as const;

type Spot = { x: number; y: number; z: number };

/** Hvor højt noget høres på afstanden `d` (0-1). */
export const fireLevel = (d: number, reach: number) => Math.max(0, 1 - d / reach) ** 1.8;

/** Lejrbålets lyde (6.157): det nærmeste bål knitrer, og brænde og tramp høres fra deres sted. */
export class FireAudio {
  private ctx: BaseAudioContext | null = null;
  private bank!: SoundBank;
  private loops!: LoopPlayer<"campfire">;
  private pan!: PannerNode;
  private readonly last = new Map<string, number>();
  private waiting: Array<{ kind: keyof typeof NOISES; at: Spot }> = [];

  noise(kind: keyof typeof NOISES, at: Spot) {
    if (this.waiting.length < 6) this.waiting.push({ kind, at: { x: at.x, y: at.y, z: at.z } });
  }

  /** `fire`: det nærmeste bål, der brænder, og hvor kraftigt (0-1). */
  update(ctx: BaseAudioContext, fire: (Spot & { size: number }) | null, ears: Spot, dt: number) {
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.bank = new SoundBank(ctx);
      this.loops = new LoopPlayer(ctx, this.bank, 0.3);
      this.pan = direction(ctx, 0, 0, 0);
      this.pan.connect(ctx.destination);
      for (const n of Object.values(NOISES)) this.bank.get(n.file);
    }
    const master = (audioSettings.getVolume() / 100) ** 1.5;
    const away = (p: Spot) => Math.hypot(p.x - ears.x, p.y - ears.y, p.z - ears.z);
    if (fire) {
      const t = ctx.currentTime;
      this.pan.positionX.setTargetAtTime(fire.x, t, 0.1);
      this.pan.positionY.setTargetAtTime(fire.y, t, 0.1);
      this.pan.positionZ.setTargetAtTime(fire.z, t, 0.1);
    }
    this.loops.set("campfire", fire ? LOOP_GAIN * master * fire.size * fireLevel(away(fire), REACH) : 0, dt, this.pan);
    const now = this.waiting;
    this.waiting = [];
    for (const { kind, at } of now) {
      const { file, gain } = NOISES[kind];
      const level = gain * master * fireLevel(away(at), NOISE_REACH);
      const buffer = level > 0.003 ? this.bank.get(file) : null;
      if (!buffer) continue;
      const { index, start, length } = pickCut(file, this.last.get(file));
      this.last.set(file, index);
      const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 0.93 + Math.random() * 0.14 });
      const pan = direction(ctx, at.x, at.y, at.z);
      source.connect(new GainNode(ctx, { gain: level })).connect(pan).connect(ctx.destination);
      source.onended = () => pan.disconnect();
      source.start(ctx.currentTime, start, length);
    }
  }
}

import type { DoorDef } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";
import { SoundBank, pickCut } from "./soundBank";
import { direction } from "./soundscape";

/** Så langt væk (m) kan en dør høres. */
const REACH = 55;

/** Hængslerne og braget efter dørens slags; slåen er fælles. Filerne er lige høje (scripts/sounds/build_sounds.py). */
const CREAK = { gate: "door_gate", boards: "door_boards", bank: "door_boards" } as const;
const SLAM = { gate: "slam_gate", boards: "slam_boards", bank: "slam_boards" } as const;
const LATCH = "door_latch";
type DoorCut = (typeof CREAK)[keyof typeof CREAK] | (typeof SLAM)[keyof typeof SLAM] | typeof LATCH;

/** Dørenes lyde (6.155). */
export class DoorAudio {
  private ctx: BaseAudioContext | null = null;
  private bank!: SoundBank;
  private readonly last = new Map<DoorCut, number>();
  private waiting: Array<{ door: DoorDef; open: boolean }> = [];

  moved(door: DoorDef, open: boolean) {
    if (this.waiting.length < 8) this.waiting.push({ door, open });
  }

  update(ctx: BaseAudioContext, ears: { x: number; y: number; z: number }) {
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.bank = new SoundBank(ctx);
      // Hentes på forhånd, så den første dør også kan høres; de er små.
      for (const name of [LATCH, ...Object.values(CREAK), ...Object.values(SLAM)]) this.bank.get(name);
    }
    const now = this.waiting;
    if (now.length === 0) return;
    this.waiting = [];
    for (const { door, open } of now) {
      const near = 1 - Math.hypot(door.x - ears.x, door.z - ears.z) / REACH;
      if (near <= 0) continue;
      const out = new GainNode(ctx, { gain: near ** 1.5 * (audioSettings.getVolume() / 100) ** 1.5 });
      const pan = direction(ctx, door.x, ears.y, door.z);
      out.connect(pan).connect(ctx.destination);
      let left = 2;
      const done = () => {
        if (--left === 0) pan.disconnect();
      };
      const play = (name: DoorCut, delay: number, gain: number) => {
        const buffer = this.bank.get(name);
        if (!buffer) return done();
        const { index, start, length } = pickCut(name, this.last.get(name));
        this.last.set(name, index);
        const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 0.95 + Math.random() * 0.1 });
        source.connect(new GainNode(ctx, { gain })).connect(out);
        source.onended = done;
        source.start(ctx.currentTime + delay, start, length);
      };
      // Åbning: slåen og så hængslerne. Lukning: hængslerne og så braget.
      if (open) {
        play(LATCH, 0, 0.45);
        play(CREAK[door.look], 0.12, 0.5);
      } else {
        play(CREAK[door.look], 0, 0.4);
        play(SLAM[door.look], 1, door.look === "gate" ? 0.9 : 0.6);
      }
    }
  }
}

import type { DoorDef } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";
import { direction } from "./soundscape";

/** Så langt væk (m) kan en dør høres. */
const REACH = 55;

/** Hængslernes knirken: små ryk, der bliver tættere, mens døren får fart. Regnet ud i stedet for en fil. */
function creak(ctx: BaseAudioContext, low: number): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 1.15);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let phase = 0;
  let ring = 0;
  let speed = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const rate = low * (0.35 + 0.8 * Math.sin(Math.PI * t) + 0.12 * Math.sin(t * 31));
    phase += rate / ctx.sampleRate;
    let kick = 0;
    if (phase >= 1) {
      phase -= 1;
      kick = 0.7 + 0.3 * Math.random();
    }
    // Et svagt dæmpet træk i træet omkring 420 Hz.
    const w = (2 * Math.PI * 420) / ctx.sampleRate;
    speed += kick * 0.5 - ring * w * w - speed * 0.02;
    ring += speed;
    data[i] = Math.tanh(ring * w * 1.4) * Math.min(1, t / 0.05, (1 - t) / 0.2) * 0.5;
  }
  return buffer;
}
/** Døren, der falder i, eller slåen, der går fra. */
function thud(ctx: BaseAudioContext): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let soft = 0;
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate;
    soft += 0.2 * (Math.random() * 2 - 1 - soft);
    data[i] = Math.min(1, t / 0.003) * (0.7 * Math.sin(2 * Math.PI * (62 + 40 * Math.exp(-t * 30)) * t) * Math.exp(-t * 11) + 1.1 * soft * Math.exp(-t * 28));
  }
  return buffer;
}

/** Dørenes lyde (6.155). */
export class DoorAudio {
  private ctx: BaseAudioContext | null = null;
  private sounds: { gate: AudioBuffer; boards: AudioBuffer; thud: AudioBuffer } | null = null;
  private waiting: Array<{ door: DoorDef; open: boolean }> = [];

  moved(door: DoorDef, open: boolean) {
    if (this.waiting.length < 8) this.waiting.push({ door, open });
  }

  update(ctx: BaseAudioContext, ears: { x: number; y: number; z: number }) {
    const now = this.waiting;
    if (now.length === 0) return;
    this.waiting = [];
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.sounds = { gate: creak(ctx, 34), boards: creak(ctx, 58), thud: thud(ctx) };
    }
    for (const { door, open } of now) {
      const near = 1 - Math.hypot(door.x - ears.x, door.z - ears.z) / REACH;
      if (near <= 0) continue;
      const out = new GainNode(ctx, { gain: near ** 1.5 * (audioSettings.getVolume() / 100) ** 1.5 });
      const pan = direction(ctx, door.x, ears.y, door.z);
      out.connect(pan).connect(ctx.destination);
      const play = (buffer: AudioBuffer, delay: number, gain: number, last = false) => {
        const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 0.93 + Math.random() * 0.14 });
        source.connect(new GainNode(ctx, { gain })).connect(out);
        if (last) source.onended = () => pan.disconnect();
        source.start(ctx.currentTime + delay);
      };
      // Åbning: slåen og så hængslerne. Lukning: hængslerne og så braget.
      play(this.sounds!.thud, open ? 0 : 1, open ? 0.45 : 0.9, !open);
      play(this.sounds![door.look], open ? 0.08 : 0, 0.55, open);
    }
  }
}

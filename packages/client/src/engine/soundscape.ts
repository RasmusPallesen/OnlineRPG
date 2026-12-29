import { audioSettings } from "../ui/audioSettings";
import { SoundBank, pickCut } from "./soundBank";
import { LOOPS } from "./soundFiles";
import type { CallName, LoopName, NatureMix } from "./nature";

/** Styrken af hver løkke ved fuldt kor. Filerne er lavet lige høje (se build_sounds.py). */
const LOOP_GAIN: Record<LoopName, number> = { birds: 0.36, crickets: 0.2, cicadas: 0.21, grasshoppers: 0.13, frogs: 0.24, bees: 0.12 };

/** Hvor et kald kommer fra: afstanden (m), højden over lytteren, og styrken helt tæt på. */
interface Voice {
  near: number;
  far: number;
  up: number;
  gain: number;
  /** Dyret sidder i vandet eller på bredden. */
  wet?: boolean;
}
const VOICES: Record<CallName, Voice> = {
  songbird: { near: 8, far: 45, up: 6, gain: 0.34 },
  cuckoo: { near: 60, far: 180, up: 12, gain: 0.27 },
  woodpecker: { near: 40, far: 130, up: 10, gain: 0.29 },
  lark: { near: 30, far: 90, up: 40, gain: 0.2 },
  crow: { near: 25, far: 120, up: 18, gain: 0.27 },
  rooster: { near: 40, far: 130, up: 1, gain: 0.22 },
  bee: { near: 2, far: 5, up: 0.5, gain: 0.19 },
  duck: { near: 10, far: 45, up: 0, gain: 0.26, wet: true },
  frog: { near: 4, far: 22, up: -1, gain: 0.27, wet: true },
  plop: { near: 5, far: 25, up: -1, gain: 0.19, wet: true },
  rustle: { near: 9, far: 28, up: -1, gain: 0.22 },
  owl: { near: 30, far: 130, up: 9, gain: 0.34 },
  wolf: { near: 180, far: 500, up: 20, gain: 0.29 },
  stag: { near: 120, far: 350, up: 5, gain: 0.34 },
  ice: { near: 25, far: 110, up: -1, gain: 0.34, wet: true },
};
const CALLS = Object.keys(VOICES) as CallName[];

/** Så mange dyr kalder højst på én gang, og så længe (s) er der altid mellem to af samme slags. */
const MAX_VOICES = 3;
const REST_S = 2.5;
/** Så længe (s) er løkkerne om det meste af vejen til en ny styrke, og så længe står de stille, før de smides ud. */
const GLIDE_S = 2.2;
const KEEP_S = 25;
/** Et stykke inde i filen, så mp3-formatets tomme begyndelse aldrig kommer med i løkken. */
const LOOP_IN = 0.2;

export interface Listener {
  x: number;
  y: number;
  z: number;
  /** Den vej, kameraet ser. */
  dx: number;
  dy: number;
  dz: number;
}

/** Peger lytterens ører samme vej som kameraet. Ældre Firefox har kun de gamle metoder. */
export function placeListener(ctx: BaseAudioContext, at: Listener) {
  const l = ctx.listener;
  if (l.positionX) {
    const t = ctx.currentTime;
    for (const [p, v] of [[l.positionX, at.x], [l.positionY, at.y], [l.positionZ, at.z], [l.forwardX, at.dx], [l.forwardY, at.dy], [l.forwardZ, at.dz]] as const) p.setTargetAtTime(v, t, 0.03);
  } else {
    l.setPosition(at.x, at.y, at.z);
    l.setOrientation(at.dx, at.dy, at.dz, 0, 1, 0);
  }
}

/** Et punkt i verden, lyden kommer fra. Styrken regner vi selv; panneren giver kun retningen. */
export function direction(ctx: BaseAudioContext, x: number, y: number, z: number): PannerNode {
  return new PannerNode(ctx, { panningModel: "equalpower", rolloffFactor: 0, positionX: x, positionY: y, positionZ: z });
}

interface Loop {
  gain: GainNode;
  source: AudioBufferSourceNode | null;
  silent: number;
}

/** Naturens lyde: løkker, der toner over i hinanden, og enkelte dyr, der kalder et sted omkring en. */
export class Soundscape {
  private bank: SoundBank | null = null;
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode;
  private readonly loops = new Map<LoopName, Loop>();
  private readonly wait = new Map<CallName, number>();
  private readonly rest = new Map<CallName, number>();
  private readonly last = new Map<CallName, number>();
  private voices = 0;

  /**
   * Kaldes hver billede. `mix` er null indendørs og før zonen er klar. `wetAt` fortæller, om der er vand eller is i et
   * punkt, så frøer og ænder ikke kalder fra tørt land.
   */
  update(ctx: BaseAudioContext, mix: NatureMix | null, at: Listener, dt: number, wetAt: (x: number, z: number) => boolean) {
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.bank = new SoundBank(ctx);
      this.master = new GainNode(ctx, { gain: 0 });
      this.master.connect(ctx.destination);
    }
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(mix ? (audioSettings.getVolume() / 100) ** 1.5 : 0, t, 0.5);
    placeListener(ctx, at);
    for (const name of Object.keys(LOOP_GAIN) as LoopName[]) this.loop(name, mix?.loops[name] ?? 0, dt);
    if (!mix) return;
    for (const name of CALLS) {
      const rest = (this.rest.get(name) ?? 0) - dt;
      this.rest.set(name, rest);
      // Ventetiden tælles i "kald", så den passer, også når hyppigheden ændrer sig undervejs.
      const wait = (this.wait.get(name) ?? Math.random() * 1.2) - (mix.calls[name] * dt) / 60;
      this.wait.set(name, wait);
      if (wait > 0 || rest > 0 || this.voices >= MAX_VOICES) continue;
      if (this.call(name, at, wetAt)) this.wait.set(name, Math.min(3, -Math.log(1 - Math.random())));
      else this.rest.set(name, 0.5);
    }
  }

  private loop(name: LoopName, level: number, dt: number) {
    const ctx = this.ctx!;
    let l = this.loops.get(name);
    if (level < 0.01) {
      if (!l) return;
      l.gain.gain.setTargetAtTime(0, ctx.currentTime, GLIDE_S);
      if ((l.silent += dt) < KEEP_S) return;
      l.source?.stop();
      l.gain.disconnect();
      this.loops.delete(name);
      this.bank!.drop(name);
      return;
    }
    if (!l) {
      l = { gain: new GainNode(ctx, { gain: 0 }), source: null, silent: 0 };
      l.gain.connect(this.master);
      this.loops.set(name, l);
    }
    l.silent = 0;
    if (!l.source) {
      const buffer = this.bank!.get(name);
      if (!buffer) return;
      const length = LOOPS[name];
      l.source = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart: LOOP_IN, loopEnd: LOOP_IN + length });
      l.source.connect(l.gain);
      l.source.start(0, LOOP_IN + Math.random() * length);
    }
    l.gain.gain.setTargetAtTime(LOOP_GAIN[name] * Math.min(1.3, level), ctx.currentTime, GLIDE_S);
  }

  /** Lader et dyr kalde et tilfældigt sted. Falsk, hvis lyden ikke er hentet, eller der ikke er et sted til det. */
  private call(name: CallName, at: Listener, wetAt: (x: number, z: number) => boolean): boolean {
    const ctx = this.ctx!;
    const buffer = this.bank!.get(name);
    if (!buffer) return false;
    const v = VOICES[name];
    let spot: { x: number; z: number; far: number } | null = null;
    for (let i = 0; i < 14 && !spot; i++) {
      const far = Math.random();
      const d = v.near + (v.far - v.near) * far;
      const a = Math.random() * Math.PI * 2;
      const p = { x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d, far };
      if (!v.wet || wetAt(p.x, p.z)) spot = p;
    }
    if (!spot) return false;
    const { index, start, length } = pickCut(name, this.last.get(name));
    this.last.set(name, index);
    const rate = 0.94 + Math.random() * 0.12;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    // Det fjerne er svagere og mere dumpt.
    const gain = new GainNode(ctx, { gain: v.gain * (1 - 0.72 * spot.far) * (0.75 + 0.25 * Math.random()) });
    const dull = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 14000 - 9500 * spot.far, Q: 0.3 });
    const pan = direction(ctx, spot.x, at.y + v.up, spot.z);
    source.connect(dull).connect(gain).connect(pan).connect(this.master);
    this.voices++;
    source.onended = () => {
      this.voices--;
      pan.disconnect();
    };
    source.start(0, start, length);
    this.rest.set(name, length / rate + REST_S);
    return true;
  }
}

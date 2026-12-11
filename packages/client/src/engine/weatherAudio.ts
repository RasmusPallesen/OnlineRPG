import type { WeatherLook } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";

/**
 * Lyden af vejret, syntetiseret med Web Audio (ingen lydfiler): regn er filtreret støj, vinden er
 * langsomt bølgende støj, og tordenen er et brag og en rullen af brun støj. Browseren tillader først lyd
 * efter et tryk eller et tastetryk, så lydkonteksten oprettes ved den første handling.
 */
export class WeatherAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private rainGain!: GainNode;
  private roarGain!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private whiteBuf!: AudioBuffer;
  private brownBuf!: AudioBuffer;
  private gustPhase = Math.random() * 100;

  constructor() {
    const start = () => {
      if (this.ctx) void this.ctx.resume();
      else this.build();
    };
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, start, { passive: true });
  }

  private noise(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  private loop(buf: AudioBuffer, filters: BiquadFilterNode[], out: GainNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // Hver løkke starter et tilfældigt sted, så to lag ikke gentager sig i takt.
    src.start(0, Math.random() * buf.duration);
    let node: AudioNode = src;
    for (const f of filters) {
      node.connect(f);
      node = f;
    }
    node.connect(out);
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private build() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.whiteBuf = this.noise(ctx, 3, false);
    this.brownBuf = this.noise(ctx, 6, true);
    const mk = () => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      return g;
    };
    // Regn: høj susen (dråber på blade og tage) og en dybere rislen.
    this.rainGain = mk();
    this.loop(this.whiteBuf, [this.filter("highpass", 1400), this.filter("lowpass", 9000)], this.rainGain);
    this.roarGain = mk();
    this.loop(this.brownBuf, [this.filter("lowpass", 700)], this.roarGain);
    // Vind: bølgende brun støj gennem et filter, hvis midte svinger med vindstødene.
    this.windGain = mk();
    this.windFilter = this.filter("bandpass", 380, 0.9);
    this.loop(this.brownBuf, [this.windFilter], this.windGain);
    void ctx.resume();
  }

  /** Kaldes hver billede. `look`: det blendede vejr; `outdoors`: false i krypten (ingen vejr at høre). */
  update(look: WeatherLook, outdoors: boolean, dt: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const vol = (audioSettings.getVolume() / 100) ** 1.5;
    this.master.gain.setTargetAtTime(outdoors ? vol : 0, t, 0.4);
    this.gustPhase += dt;
    // Vindstød: to langsomme sinusser giver ujævnt pust.
    const gust = 0.55 + 0.3 * Math.sin(this.gustPhase * 0.37) + 0.15 * Math.sin(this.gustPhase * 1.1 + 2);
    const wind = 0.025 + look.wind * 0.1 + look.rain * 0.05;
    this.windGain.gain.setTargetAtTime(wind * gust, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(260 + 500 * look.wind * gust, t, 0.3);
    this.rainGain.gain.setTargetAtTime(look.rain * 0.17, t, 0.5);
    this.roarGain.gain.setTargetAtTime(look.rain * look.rain * 0.55, t, 0.5);
  }

  /** Torden: knald og rullen, `delay` sekunder efter lynet (lyset er hurtigere end lyden). */
  thunder(delay: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const when = ctx.currentTime + delay;
    // Nær lyn er højt og skarpt; fjern torden er dump og rullende.
    const near = Math.max(0, 1 - delay / 3.5);
    const dur = 3.5 + (1 - near) * 3 + Math.random() * 1.5;
    const src = ctx.createBufferSource();
    src.buffer = this.brownBuf;
    const lp = this.filter("lowpass", 350 + 1100 * near, 0.6);
    lp.frequency.setValueAtTime(350 + 1100 * near, when);
    lp.frequency.exponentialRampToValueAtTime(110, when + dur);
    const g = ctx.createGain();
    const peak = 0.55 + 0.7 * near;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.04 + (1 - near) * 0.5);
    // Rullen: flere bump i halen, så det ikke bare dør ud.
    g.gain.linearRampToValueAtTime(peak * 0.55, when + dur * 0.25);
    g.gain.linearRampToValueAtTime(peak * 0.8, when + dur * 0.38);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(when, Math.random() * (this.brownBuf.duration - dur - 0.1));
    src.stop(when + dur + 0.1);
  }
}

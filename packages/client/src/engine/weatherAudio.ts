import type { WeatherLook } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";

/** Hvor meget man hører af stedets egne lyde (0-1), og dagslyset. */
export interface PlaceSounds {
  water: number;
  leaves: number;
  mill: number;
  day: number;
  /** Fårekyllingerne synger kun i den varme tid (0-1). */
  insects: number;
  /** Fuglene er flest om foråret; uglerne høres mest om vinteren (0-1). */
  birds: number;
  owls: number;
  /** Hvor meget løv der er på træerne at suse i. */
  foliage: number;
  /** Tøbrud: dryp fra tage og grene (0-1). */
  drip?: number;
}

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
  private howlGain!: GainNode;
  private howlFilter!: BiquadFilterNode;
  private waterGain!: GainNode;
  private leafGain!: GainNode;
  /** Sekunder til næste slag fra møllen og næste fugl eller fårekylling. */
  private nextKnock = 0;
  private nextCall = 3;
  private nextDrip = 0;
  private nextOwl = 12;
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
    // Snestormens hyl: en smal tone i vinden, der stiger og falder med stødene.
    this.howlGain = mk();
    this.howlFilter = this.filter("bandpass", 520, 14);
    this.loop(this.whiteBuf, [this.howlFilter], this.howlGain);
    // Rindende vand: lys, boblende støj; løvet: høj, tør susen.
    this.waterGain = mk();
    this.loop(this.whiteBuf, [this.filter("bandpass", 620, 0.6), this.filter("lowpass", 2600)], this.waterGain);
    this.leafGain = mk();
    this.loop(this.whiteBuf, [this.filter("bandpass", 3400, 0.5)], this.leafGain);
    void ctx.resume();
  }

  /**
   * Stedets egne lyde i dalen (0-1 hver): floden, løvet, møllens dunk, fugle om dagen og fårekyllinger om natten.
   * Alt er syntetiseret som vejret. Uden `place` er der stille.
   */
  private updatePlace(ctx: AudioContext, place: PlaceSounds | undefined, look: WeatherLook, dt: number) {
    const t = ctx.currentTime;
    this.waterGain.gain.setTargetAtTime(place ? place.water ** 1.5 * 0.085 + place.mill * 0.1 : 0, t, 0.8);
    this.leafGain.gain.setTargetAtTime(place ? place.leaves * (0.012 + 0.07 * look.wind) * (0.6 + 0.4 * Math.sin(this.gustPhase * 0.6)) : 0, t, 0.6);
    if (!place) return;
    const quiet = 1 - Math.min(1, look.rain * 3);
    this.nextKnock -= dt;
    if (place.mill > 0.05 && this.nextKnock <= 0) {
      // Møllens tandhjul: to dumpe slag i takt med hjulet.
      this.nextKnock = 1.14;
      for (const [at, f, v] of [[0, 92, 0.16], [0.4, 74, 0.1]] as const) this.tone(ctx, t + at, f, f * 0.6, 0.16, v * place.mill, "triangle");
    }
    const drip = place.drip ?? 0;
    this.nextDrip -= dt;
    if (drip > 0.05 && this.nextDrip <= 0) {
      // Et dryp: en kort, stigende blop.
      this.nextDrip = (0.08 + Math.random() * 0.7) / (0.3 + drip);
      const f = 700 + Math.random() * 1500;
      this.tone(ctx, t, f, f * 1.5, 0.045, (0.004 + 0.012 * Math.random()) * drip, "sine");
    }
    this.nextOwl -= dt;
    if (this.nextOwl <= 0) {
      this.nextOwl = 14 + Math.random() * 40;
      const loud = place.day < 0.2 ? 0.022 * place.owls * quiet * (0.4 + Math.random() * 0.6) : 0;
      // Natuglen: et langt tud, en pause og et skælvende.
      this.tone(ctx, t, 410, 385, 0.5, loud, "sine");
      for (let i = 0; i < 6; i++) this.tone(ctx, t + 1.6 + i * 0.11, 400 + 12 * (i % 2), 390, 0.13, loud * (0.5 + 0.1 * i), "sine");
    }
    this.nextCall -= dt;
    if (this.nextCall > 0) return;
    if (place.day > 0.4) {
      // En fugl: en kort, faldende eller stigende strofe.
      this.nextCall = (1.2 + Math.random() * (7 - 4 * Math.min(1, place.leaves))) / (0.15 + 0.85 * place.birds);
      const base = 2300 + Math.random() * 2400;
      const rise = Math.random() < 0.5 ? 1.22 : 0.8;
      const notes = 2 + Math.floor(Math.random() * 5);
      const loud = (0.006 + 0.014 * Math.random()) * quiet * (0.35 + 0.65 * Math.min(1, place.leaves)) * (0.4 + 0.6 * place.birds);
      for (let i = 0; i < notes; i++) this.tone(ctx, t + i * (0.09 + 0.05 * Math.random()), base * rise ** (i % 3), base * rise ** ((i % 3) + 0.6), 0.075, loud, "sine");
    } else {
      // Fårekyllinger: hurtige, tynde trille.
      this.nextCall = 0.5 + Math.random() * 1.1;
      const f = 4100 + Math.random() * 500;
      for (let i = 0; i < 4; i++) this.tone(ctx, t + i * 0.045, f, f, 0.03, 0.005 * quiet * place.insects * (1 - place.water * 0.4), "sine");
    }
  }

  private tone(ctx: AudioContext, at: number, from: number, to: number, length: number, volume: number, type: OscillatorType) {
    if (volume < 0.0004) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + Math.min(0.012, length / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  /** Kaldes hver billede. `look`: det blendede vejr; `outdoors`: false i krypten (ingen vejr at høre); `place`: dalens egne lyde. */
  update(look: WeatherLook, outdoors: boolean, dt: number, place?: PlaceSounds, blizzard = 0) {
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
    this.howlGain.gain.setTargetAtTime(0.16 * blizzard * gust * gust, t, 0.5);
    this.howlFilter.frequency.setTargetAtTime(380 + 420 * gust + 60 * Math.sin(this.gustPhase * 2.3), t, 0.4);
    this.updatePlace(ctx, place, look, dt);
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

import type { WeatherLook } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";
import { LoopPlayer } from "./loops";
import { SoundBank, pickCut } from "./soundBank";
import { WEATHER_LOOPS } from "./soundFiles";

/** Hvor meget man hører af stedets egne lyde (0-1). Dyrene har deres egne lyde (nature.ts og soundscape.ts). */
export interface PlaceSounds {
  water: number;
  leaves: number;
  mill: number;
  /** Hvor meget løv der er på træerne at suse i. */
  foliage: number;
  /** Brændingen ved havet (0-1). */
  surf?: number;
  /** Tøbrud: dryp fra tage og grene (0-1). */
  drip?: number;
}

type WeatherLoop = keyof typeof WEATHER_LOOPS;
type WeatherCut = "thunder_near" | "thunder_far" | "mill" | "drip";

/** Så længe (s) er en løkke om det meste af vejen til en ny styrke; kort nok til, at vindstødene kan høres. */
const GLIDE_S = 0.5;
/** Tid (s) mellem møllens slag. */
const KNOCK_S = 1.14;

/**
 * Lyden af vejret og stedet: regn, vind, snestorm, vand og løv er løkker, og torden, møllens dunk og dryp er enkelte
 * lyde (filerne laves af scripts/sounds/build_sounds.py og er lige høje; styrken bestemmes her). Browseren tillader
 * først lyd efter et tryk eller et tastetryk, så lydkonteksten oprettes ved den første handling.
 */
export class WeatherAudio {
  private ctx: AudioContext | null = null;
  private silent = false;
  private bank!: SoundBank;
  private loops!: LoopPlayer<WeatherLoop>;
  private master!: GainNode;
  private windFilter!: BiquadFilterNode;
  /** Sekunder til næste slag fra møllen og næste dryp. */
  private nextKnock = 0;
  private nextDrip = 0;
  private readonly last = new Map<WeatherCut, number>();
  private gustPhase = Math.random() * 100;

  constructor() {
    const start = () => {
      if (!this.ctx) this.build();
      if (!this.silent) void this.ctx?.resume();
    };
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, start, { passive: true });
  }

  /** Lydkonteksten, som alle spillets lyde deler; null, til man har trykket første gang. */
  get context(): AudioContext | null {
    return this.ctx?.state === "running" ? this.ctx : null;
  }

  private build() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.bank = new SoundBank(ctx);
    this.loops = new LoopPlayer(ctx, this.bank, GLIDE_S);
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(ctx.destination);
    // Vinden er dump, når den er svag, og bliver lysere i stødene.
    this.windFilter = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 800, Q: 0.3 });
    this.windFilter.connect(this.master);
    if (this.silent) void ctx.suspend();
  }

  /** Uden for verden (startskærmen) og under indlæsning holder alle spillets lyde pause. */
  setSilent(silent: boolean) {
    if (silent === this.silent) return;
    this.silent = silent;
    void (silent ? this.ctx?.suspend() : this.ctx?.resume());
  }

  /** Spiller en tilfældig udgave af en enkelt lyd. Intet sker, hvis filen ikke er hentet endnu. */
  private play(name: WeatherCut, volume: number, when = 0, rate = 1) {
    const buffer = this.bank.get(name);
    if (!buffer) return;
    const { index, start, length } = pickCut(name, this.last.get(name));
    this.last.set(name, index);
    const source = new AudioBufferSourceNode(this.ctx!, { buffer, playbackRate: rate });
    const gain = new GainNode(this.ctx!, { gain: volume });
    source.connect(gain).connect(this.master);
    source.onended = () => gain.disconnect();
    source.start(when, start, length);
  }

  /** Møllens dunk og tøbruddets dryp. */
  private updatePlace(place: PlaceSounds, dt: number) {
    this.nextKnock -= dt;
    if (place.mill > 0.05 && this.nextKnock <= 0) {
      this.nextKnock = KNOCK_S;
      this.play("mill", 0.3 * place.mill);
    }
    const drip = place.drip ?? 0;
    this.nextDrip -= dt;
    if (drip > 0.05 && this.nextDrip <= 0) {
      this.nextDrip = (0.08 + Math.random() * 0.7) / (0.3 + drip);
      this.play("drip", (0.01 + 0.03 * Math.random()) * drip, 0, 0.8 + Math.random() * 0.5);
    }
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
    this.windFilter.frequency.setTargetAtTime(700 + 5000 * look.wind * gust, t, 0.3);
    const set = (name: WeatherLoop, volume: number, out: AudioNode = this.master) => this.loops.set(name, outdoors ? volume : 0, dt, out);
    set("wind", (0.02 + look.wind * 0.08 + look.rain * 0.04) * gust, this.windFilter);
    set("blizzard", 0.2 * blizzard * (0.4 + 0.6 * gust));
    // Let regn er enkelte dråber; når det øser ned, tager skyllet over.
    set("rain", look.rain * (0.6 - 0.25 * look.rain));
    set("downpour", look.rain * look.rain * 0.5);
    set("river", place ? place.water ** 1.5 * 0.13 + place.mill * 0.15 : 0);
    // Bølgerne slår hårdere, når det blæser.
    set("surf", (place?.surf ?? 0) ** 1.5 * (0.2 + 0.2 * look.wind));
    set("foliage", place ? place.leaves * (0.03 + 0.2 * look.wind) * (0.6 + 0.4 * Math.sin(this.gustPhase * 0.6)) : 0);
    if (place && outdoors) this.updatePlace(place, dt);
    // Tordenen skal være hentet, før det første lyn slår ned.
    if (outdoors && look.rain > 0.3) for (const name of ["thunder_near", "thunder_far"] as const) this.bank.get(name);
  }

  /** Torden: brag og rullen, `delay` sekunder efter lynet (lyset er hurtigere end lyden). */
  thunder(delay: number) {
    const ctx = this.context;
    if (!ctx) return;
    // Nær lyn er højt og skarpt; fjern torden er dump og rullende.
    const near = Math.max(0, 1 - delay / 3.5);
    this.play(near > 0.4 ? "thunder_near" : "thunder_far", 0.6 + 0.6 * near, ctx.currentTime + delay, 0.88 + Math.random() * 0.2);
  }
}

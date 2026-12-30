import { audioSettings } from "../ui/audioSettings";

/**
 * Kampmusikken (6.153): to stykker (kamp og boss), hver i to lag, der går i takt. Det lave lag kommer, når kampen
 * bliver alvorlig, og det høje oven i, når den bliver farlig. Filerne er lavet af scripts/music/battle.py.
 */
export type BattlePiece = "battle" | "boss";

/** Løkkernes længde (s); filen har PAD sekunder af løkken på begge sider, så sømmen aldrig ligger i filens kant. */
export const LOOPS: Record<BattlePiece, number> = { battle: (16 * 4 * 60) / 104, boss: (16 * 6 * 60) / 126 };
const PAD = 0.25;

/** Sekunder, musikken er om at komme, om at gå, og så længe den bliver, når faren er ovre. */
const RISE_S = 1.1;
const FALL_S = 3.5;
const HOLD_S = 4;
const RETRY_S = 20;
/** Styrken i forhold til nattemusikken. */
const GAIN = 0.75;

export interface Foe {
  level: number;
  elite: boolean;
}

/** Hvor farlig kampen er for en selv (0-1): hvor mange, hvor stærke, og hvor lidt liv man har tilbage. */
export function dangerOf(me: { level: number; life: number }, foes: readonly Foe[]): number {
  if (!foes.length) return 0;
  let sum = 0;
  for (const f of foes) sum += Math.min(0.7, Math.max(0.03, 0.28 + 0.07 * (f.level - me.level))) * (f.elite ? 1.8 : 1);
  if (me.life < 0.5) sum += 0.8 * (0.5 - me.life);
  return Math.min(1, sum);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** De to lags styrke ud fra faren. En boss har altid det lave lag og begge, når han er ved at falde (`life`). */
export function layersFor(danger: number, boss: { life: number } | null): { low: number; high: number } {
  const high = smooth(0.5, 0.85, danger);
  if (!boss) return { low: smooth(0.2, 0.45, danger), high };
  return { low: 1, high: Math.max(high, boss.life < 0.45 ? 1 : 0.45) };
}

interface Playing {
  sources: AudioBufferSourceNode[];
  low: GainNode;
  high: GainNode;
}

export class BattleMusic {
  private ctx: BaseAudioContext | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly busy = new Set<string>();
  private readonly failed = new Map<string, number>();
  private readonly playing = new Map<BattlePiece, Playing>();
  private readonly level: Record<BattlePiece, { low: number; high: number }> = { battle: { low: 0, high: 0 }, boss: { low: 0, high: 0 } };
  private hold = 0;
  private last = { low: 0, high: 0 };
  private piece: BattlePiece = "battle";

  /** Hvor meget den fylder nu (0-1), så zonens egen musik kan vige. */
  get presence(): number {
    return Math.min(1, Math.max(this.level.battle.low, this.level.boss.low));
  }

  /** Kaldes hver billede, når lyden er tændt. */
  update(ctx: BaseAudioContext, danger: number, boss: { life: number } | null, dt: number) {
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.playing.clear();
      this.buffers.clear();
    }
    let want = layersFor(danger, boss);
    if (want.low > 0) {
      this.hold = HOLD_S;
      this.last = want;
      this.piece = boss ? "boss" : "battle";
    } else if ((this.hold -= dt) > 0) want = this.last;
    const volume = (audioSettings.getVolume("music") / 100) ** 1.5 * GAIN;
    for (const piece of ["battle", "boss"] as const) {
      const level = this.level[piece];
      const on = piece === this.piece && volume > 0 ? want : { low: 0, high: 0 };
      const playing = on.low > 0 ? this.start(piece) : this.playing.get(piece);
      if (!playing) {
        level.low = level.high = 0;
        continue;
      }
      for (const layer of ["low", "high"] as const) {
        level[layer] += (on[layer] - level[layer]) * (1 - Math.exp(-dt / (on[layer] > level[layer] ? RISE_S : FALL_S)));
        playing[layer].gain.setTargetAtTime(level[layer] * volume, ctx.currentTime, 0.05);
      }
      if (on.low === 0 && level.low < 0.004 && level.high < 0.004) this.stop(piece);
    }
  }

  /** Bossen er faldet: temaet slipper, og en sidste akkord klinger ud. */
  victory() {
    if (!this.ctx || !this.playing.has("boss")) return;
    this.hold = 0;
    this.level.boss.low *= 0.3;
    this.level.boss.high = 0;
    const buffer = this.buffer("boss_won");
    if (!buffer) return;
    const gain = new GainNode(this.ctx, { gain: (audioSettings.getVolume("music") / 100) ** 1.5 * GAIN });
    const source = new AudioBufferSourceNode(this.ctx, { buffer });
    source.connect(gain).connect(this.ctx.destination);
    source.onended = () => gain.disconnect();
    source.start();
  }

  private start(piece: BattlePiece): Playing | null {
    const ready = this.playing.get(piece);
    if (ready) return ready;
    // Begge lag skal begynde på samme tid, så de venter på hinanden.
    const buffers = [this.buffer(`${piece}_low`), this.buffer(`${piece}_high`)];
    if (piece === "boss") this.buffer("boss_won");
    if (!buffers[0] || !buffers[1]) return null;
    const ctx = this.ctx!;
    const at = ctx.currentTime + 0.05;
    const gains = buffers.map(() => new GainNode(ctx, { gain: 0 }));
    const sources = buffers.map((buffer, i) => {
      const source = new AudioBufferSourceNode(ctx, { buffer: buffer!, loop: true, loopStart: PAD, loopEnd: PAD + LOOPS[piece] });
      source.connect(gains[i]!).connect(ctx.destination);
      source.start(at, PAD);
      return source;
    });
    const playing = { sources, low: gains[0]!, high: gains[1]! };
    this.playing.set(piece, playing);
    return playing;
  }

  private stop(piece: BattlePiece) {
    const p = this.playing.get(piece);
    if (!p) return;
    for (const s of p.sources) s.stop();
    p.low.disconnect();
    p.high.disconnect();
    this.playing.delete(piece);
    this.level[piece].low = this.level[piece].high = 0;
    // Bossens stykke er sjældent og fylder meget i hukommelsen.
    if (piece === "boss") for (const name of ["boss_low", "boss_high", "boss_won"]) this.buffers.delete(name);
  }

  /** En fil, eller null, mens den hentes (første gang den skal høres). */
  private buffer(name: string): AudioBuffer | null {
    const ready = this.buffers.get(name);
    if (ready) return ready;
    const ctx = this.ctx!;
    if (this.busy.has(name) || ctx.currentTime < (this.failed.get(name) ?? -1)) return null;
    this.busy.add(name);
    void fetch(`/music/${name}.mp3`)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`${name}: ${res.status}`))))
      .then((data) => ctx.decodeAudioData(data))
      .then((b) => void (this.ctx === ctx && this.buffers.set(name, b)))
      .catch(() => this.failed.set(name, ctx.currentTime + RETRY_S))
      .finally(() => this.busy.delete(name));
    return null;
  }
}

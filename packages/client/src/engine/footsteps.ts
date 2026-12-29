import type { ZoneDef } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";
import { SoundBank, pickCut } from "./soundBank";
import { direction } from "./soundscape";

/**
 * Fodtrin. Skridtet falder, når figurens fod rammer jorden i animationen, og lyden følger underlaget. Trinnene skal
 * mærkes mere end høres: de ligger under naturens lyde, varierer hver gang og har deres egen lydstyrke.
 */

export type Surface = "grass" | "leaves" | "dirt" | "stone" | "wood" | "snow" | "water";

/** Det, der er under foden. Afstande er i meter og negative inde på fladen; resten er 0-1. */
export interface Ground {
  look: ZoneDef["look"];
  /** Vandets dybde. */
  depth: number;
  /** Så højt over terrænet foden står: på en trappe, en bro eller et gulv. */
  raised: number;
  /** Gulvet er af træ (bro, badebro, hytte), når man står på noget. */
  wooden: boolean;
  snow: number;
  /** Afstand til brosten og til grus eller vej. */
  paving: number;
  road: number;
  /** Skygge under træer, bar jord og hvor mange faldne blade årstiden har. */
  shade: number;
  bare: number;
  leaves: number;
}

export function surfaceOf(g: Ground): Surface {
  if (g.look === "crypt" || g.look === "castle") return "stone";
  if (g.depth > 0.04) return "water";
  if (g.wooden) return "wood";
  if (g.raised > 0.3) return "stone";
  if (g.snow > 0.4) return "snow";
  if (g.look === "ash") return "dirt";
  if (g.paving < 0) return "stone";
  if (g.road < 0) return "dirt";
  if (g.shade > 0.4 && g.leaves > 0.3) return "leaves";
  if (g.bare > 0.55) return "dirt";
  return "grass";
}

/** Styrken i løb. Hårde flader har skarpe anslag og er derfor sat ned. */
const GAIN: Record<Surface, number> = { grass: 0.185, leaves: 0.095, dirt: 0.17, stone: 0.12, wood: 0.19, snow: 0.13, water: 0.075 };
/** Andre figurer høres kun tæt på og svagere end ens egne trin. */
const REACH = 15;
const OTHERS = 0.55;
const MAX_OTHERS = 4;
/** Hurtigere kan to skridt ikke følge hinanden (s). */
const MIN_GAP = 0.17;

/** Finder øjeblikket, hvor en fod rammer jorden, ud fra dens højde over figurens fødder. */
export class FootFall {
  private low = Number.POSITIVE_INFINITY;
  private high = Number.NEGATIVE_INFINITY;
  private lifted = false;

  /** Sandt i det billede, foden sættes. */
  update(height: number, dt: number): boolean {
    // Laveste og højeste punkt glemmes langsomt, så både gang, løb og skrå bakker passer.
    const slack = dt * 0.12;
    this.low = Math.min(height, this.low + slack);
    this.high = Math.max(height, this.high - slack);
    const range = this.high - this.low;
    if (range < 0.04) return false;
    const up = (height - this.low) / range;
    if (up > 0.5) this.lifted = true;
    else if (up < 0.2 && this.lifted) {
      this.lifted = false;
      return true;
    }
    return false;
  }
}

/** En figur, der kan høres gå. */
export interface Walker {
  id: string;
  own: boolean;
  x: number;
  y: number;
  z: number;
  airborne: boolean;
  /** Tåballernes højde over figurens fødder, eller null, mens modellen hentes, og for dyr uden menneskefødder. */
  feet: readonly [left: number, right: number] | null;
}

interface Track {
  feet: [FootFall, FootFall];
  x: number;
  z: number;
  speed: number;
  since: number;
  air: number;
  seen: number;
  last: number;
}

export class Footsteps {
  private bank: SoundBank | null = null;
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode;
  private readonly tracks = new Map<string, Track>();
  private frame = 0;

  /** Kaldes hver billede. `surface` slås kun op, når en fod rammer jorden; null: ingen lyd (man svømmer). */
  update(ctx: BaseAudioContext, walkers: readonly Walker[], ears: { x: number; y: number; z: number }, dt: number, surface: (w: Walker) => Surface | null) {
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.bank = new SoundBank(ctx);
      this.master = new GainNode(ctx, { gain: 0 });
      this.master.connect(ctx.destination);
    }
    this.frame++;
    this.master.gain.setTargetAtTime((audioSettings.getVolume("steps") / 100) ** 1.5, ctx.currentTime, 0.1);
    const away = (w: Walker) => Math.hypot(w.x - ears.x, w.y - ears.y, w.z - ears.z);
    const others = walkers.filter((w) => !w.own && w.feet && away(w) < REACH).sort((a, b) => away(a) - away(b));
    for (const w of [...walkers.filter((o) => o.own), ...others.slice(0, MAX_OTHERS)]) {
      const strength = this.step(w, dt);
      if (strength <= 0) continue;
      const kind = surface(w);
      if (kind) this.play(w, kind, strength * (w.own ? 1 : OTHERS * (1 - away(w) / REACH)));
    }
    if (this.frame % 300 === 0) for (const [id, s] of this.tracks) if (this.frame - s.seen > 300) this.tracks.delete(id);
  }

  /** Hvor hårdt figuren sætter foden i dette billede (0 = ingen fod ramte jorden). */
  step(w: Walker, dt: number): number {
    let s = this.tracks.get(w.id);
    if (!s || this.frame - s.seen > 30) this.tracks.set(w.id, (s = { feet: [new FootFall(), new FootFall()], x: w.x, z: w.z, speed: 0, since: 1, air: 0, seen: this.frame, last: -1 }));
    const moved = dt > 0 ? Math.hypot(w.x - s.x, w.z - s.z) / dt : 0;
    // Et spring (teleport eller rettelse fra serveren) er ikke fart.
    if (moved < 20) s.speed += (moved - s.speed) * (1 - Math.exp(-dt / 0.08));
    s.x = w.x;
    s.z = w.z;
    s.seen = this.frame;
    s.since += dt;
    if (w.airborne) {
      s.air += dt;
      return 0;
    }
    const landed = s.air > 0.3;
    s.air = 0;
    let down = landed;
    if (w.feet) for (const i of [0, 1] as const) if (s.feet[i].update(w.feet[i], dt)) down = true;
    if (!down || s.since < MIN_GAP || (!landed && s.speed < 0.5)) return 0;
    s.since = 0;
    // Gang (2,4 m/s) er omtrent halvt så høj som løb (6 m/s).
    return landed ? 1.15 : 0.3 + 0.7 * Math.min(1, s.speed / 6);
  }

  private play(w: Walker, surface: Surface, strength: number) {
    const ctx = this.ctx!;
    const buffer = this.bank!.get(`step_${surface}`);
    if (!buffer) return;
    const track = this.tracks.get(w.id)!;
    const { index, start, length } = pickCut(`step_${surface}`, track.last);
    track.last = index;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 0.92 + Math.random() * 0.16 });
    const gain = new GainNode(ctx, { gain: GAIN[surface] * strength * (0.7 + 0.3 * Math.random()) });
    source.connect(gain);
    let end: AudioNode = gain;
    // Ens egne trin ligger midt i hovedet; de andres kommer fra den side, de går på.
    if (!w.own) gain.connect((end = direction(ctx, w.x, w.y, w.z)));
    end.connect(this.master);
    source.onended = () => end.disconnect();
    source.start(0, start, length);
  }
}

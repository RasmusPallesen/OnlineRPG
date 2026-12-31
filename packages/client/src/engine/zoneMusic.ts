import type { ZoneId } from "@onlinerpg/shared";
import { sunElevation } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";

/** Zonernes nattemusik. Dalens er lavet af scripts/music/valley_night.py. */
const NIGHT_MUSIC: Partial<Record<ZoneId, string>> = { valley: "/music/valley_night.mp3" };

/** Sekunder, stykkets slutning og begyndelse klinger sammen, når det går i ring. */
export const OVERLAP_S = 6;
/** Sekunder, musikken er om det meste af vejen, når man skifter zone, eller uret stilles. */
const GLIDE_S = 2.5;
/** Sekunder mellem to forsøg på at spille, hvis browseren siger nej, eller hentningen fejler. */
const RETRY_S = 5;

/** Hvor meget nattemusik der høres (0-1) ved solens fase: den toner ind fra solnedgang og er væk igen ved solopgang. */
export function nightMusic(phase: number): number {
  const t = Math.min(1, Math.max(0, -sunElevation(phase) / 0.35));
  return t * t * (3 - 2 * t);
}

/** Styrken et sted i stykket (0-1), så to afspilninger, der overlapper, tilsammen lyder jævnt. */
export function seamGain(at: number, length: number): number {
  const edge = Math.min(at, length - at) / OVERLAP_S;
  return Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, edge)));
}

/**
 * Musikken i en zone. Den streames fra to afspillere, der skiftes og toner over i hinanden, så hverken filformatet
 * eller browseren giver et hul i løkken. Filen hentes først, når den skal høres. Browseren tillader først lyd efter
 * et tryk eller et tastetryk.
 */
export class ZoneMusic {
  private allowed = false;
  private src: string | null = null;
  private players: HTMLAudioElement[] = [];
  private level = 0;
  private wait = 0;

  constructor(private readonly create: (src: string) => HTMLAudioElement = (src) => new Audio(src)) {
    const allow = () => {
      this.allowed = true;
    };
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, allow, { passive: true, once: true });
  }

  /** Kaldes hver billede. `zone`: null, mens der ikke er nogen zone. `duck` (0-1): så meget viger den for kampmusikken. */
  update(zone: ZoneId | null, phase: number, dt: number, duck = 0) {
    if (!this.allowed) return;
    const src = (zone && NIGHT_MUSIC[zone]) ?? null;
    const volume = (audioSettings.getVolume("music") / 100) ** 1.5;
    const target = src && (!this.src || src === this.src) ? nightMusic(phase) * volume * (1 - duck) : 0;
    this.level += (target - this.level) * (1 - Math.exp(-dt / GLIDE_S));
    if (target === 0 && this.level < 0.002) {
      this.stop();
      return;
    }
    if (!this.src) this.src = src;
    this.wait -= dt;
    this.play();
    for (const p of this.players) if (!p.paused) p.volume = Math.min(1, this.level * seamGain(p.currentTime, p.duration || Infinity));
  }

  /** Sørger for, at en afspiller er i gang, og at den næste begynder, før den slutter. */
  private play() {
    const on = this.players.filter((p) => !p.paused && !p.ended && !p.error);
    const last = on[0];
    if (on.length > 1 || (last && !(last.duration - last.currentTime <= OVERLAP_S)) || this.wait > 0) return;
    let next = this.players.find((p) => !on.includes(p));
    if (!next) {
      next = this.create(this.src!);
      this.players.push(next);
    }
    // Efter en netværksfejl skal filen hentes forfra.
    if (next.error) next.load();
    next.currentTime = 0;
    next.volume = 0;
    this.wait = RETRY_S;
    next.play().catch(() => {
      /* prøves igen om lidt */
    });
  }

  /** Tavs med det samme (verden forlades). */
  stop() {
    for (const p of this.players) p.pause();
    this.players = [];
    this.src = null;
    this.level = 0;
    this.wait = 0;
  }
}

import type { ZoneId } from "@onlinerpg/shared";

/** Ankomsten til en zone (6.168): hvor meget der er hentet, og hvornår scenen kører roligt nok til at blive vist. */
export interface ArrivalInfo {
  zone: ZoneId;
  /** Hvad der sker lige nu. */
  step: string;
  /** 0-1; går aldrig tilbage. */
  progress: number;
}

/** Den del af THREE.LoadingManager, der tælles på. */
interface Manager {
  onStart?: (url: string, loaded: number, total: number) => void;
  onLoad: () => void;
  onProgress: (url: string, loaded: number, total: number) => void;
}

/** Tæller filerne, som Three's indlæsere henter (modeller og teksturer). */
export class FileCount {
  busy = false;
  private done = 0;
  private total = 0;
  private before = 0;

  constructor(manager: Manager) {
    // Tallene i manageren løber videre gennem hele spillet; her regnes fra det sidste begin().
    const seen = (_url: string, done: number, total: number) => {
      this.busy = done < total;
      this.done = done;
      this.total = total;
    };
    manager.onStart = seen;
    manager.onProgress = seen;
    manager.onLoad = () => (this.busy = false);
  }

  begin() {
    this.before = this.done;
  }

  /** Andelen (0-1) af det, der er bedt om siden begin(). */
  get share(): number {
    const wanted = this.total - this.before;
    return wanted > 0 ? (this.done - this.before) / wanted : 0;
  }
}

/** Så længe (ms) og så mange billeder i træk skal scenen være i ro. */
export const CALM_MS = 700;
export const CALM_FRAMES = 6;
/** Et billede på højst så mange ms er altid hurtigt nok (30 billeder i sekundet). */
const SMOOTH_MS = 34;
/** På en langsom maskine er det nok, at billederne er jævne: højst så meget langsommere end det hurtigste for nylig. */
const EVEN = 1.6;
const RECENT = 20;

/**
 * Afgør, hvornår scenen er til at spille i: intet hentes eller bygges, der kommer ikke nye modeller, teksturer eller
 * shadere til grafikkortet, og billederne kommer jævnt.
 */
export class SettleWatch {
  private last: number | null = null;
  private resources = -1;
  private calmSince = 0;
  private frames = 0;
  private readonly recent: number[] = [];

  /** Kaldes for hvert billede. `resources` er antallet af ting på grafikkortet. Returnerer, hvor tæt på ro scenen er (1 = klar). */
  frame(now: number, busy: boolean, resources: number): number {
    const ms = this.last === null ? Infinity : now - this.last;
    this.last = now;
    const best = Math.min(...this.recent, ms);
    this.recent.push(ms);
    if (this.recent.length > RECENT) this.recent.shift();
    const smooth = ms <= Math.max(SMOOTH_MS, best * EVEN);
    if (busy || !smooth || resources !== this.resources) {
      this.resources = resources;
      this.calmSince = now;
      this.frames = 0;
      return 0;
    }
    this.frames++;
    return Math.min(1, (now - this.calmSince) / CALM_MS, this.frames / CALM_FRAMES);
  }
}

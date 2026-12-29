import { WEATHER_LOOK, nextWeather, snowCover, temperatureAt, weatherName, worldDays, type WeatherId, type WeatherMessage } from "@onlinerpg/shared";

type Listener = (message: WeatherMessage) => void;

/** Hvor længe naturens vejr holder (ægte minutter): fra og til. */
const NATURE_MIN_MS = 8 * 60_000;
const NATURE_MAX_MS = 20 * 60_000;

/**
 * Vejret i hele verden. Naturen skifter det af sig selv (en kæde af sandsynligheder, aldrig til
 * det samme); spilmesteren og administratorerne kan sætte det, og så holder det i et antal
 * minutter, før naturen tager over. Det gemmes ikke: efter en genstart begynder verden med klart vejr.
 */
export class WeatherService {
  private id: WeatherId = "clear";
  private by: WeatherMessage["by"] = "natur";
  private since = Date.now();
  private until: number;
  private timer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly rnd: () => number = Math.random,
    private readonly now: () => number = Date.now,
    /** Verdens tid i døgn: årstiden afgør, hvilket vejr der er sandsynligt, og om det sner. */
    private readonly days: () => number = () => worldDays(now()),
  ) {
    this.until = this.now() + this.span();
  }

  private span() {
    return NATURE_MIN_MS + this.rnd() * (NATURE_MAX_MS - NATURE_MIN_MS);
  }

  start() {
    this.timer = setInterval(() => this.tick(), 15_000);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Skifter vejret, når tiden er gået. */
  tick() {
    if (this.now() < this.until) return;
    this.change(nextWeather(this.id, this.rnd, this.days()), "natur", this.span());
  }

  /** Sætter vejret (spilmester eller administrator); naturen tager over igen efter `minutes`. */
  set(id: WeatherId, minutes: number, by: WeatherMessage["by"] = "spilmester") {
    this.change(id, by, minutes * 60_000);
  }

  private change(id: WeatherId, by: WeatherMessage["by"], ms: number) {
    this.id = id;
    this.by = by;
    this.since = this.now();
    this.until = this.since + ms;
    const message = this.current;
    for (const l of this.listeners) {
      try {
        l(message);
      } catch (e) {
        console.error("[vejr] en zone kunne ikke tage imod vejret:", e);
      }
    }
  }

  get current(): WeatherMessage {
    return { id: this.id, by: this.by };
  }

  /** Temperaturen i dalbunden lige nu. */
  private temperature(): number {
    return temperatureAt(this.days(), WEATHER_LOOK[this.id].cover);
  }

  /** Vejrets navn, som det ser ud nu: regnen er slud eller sne, når det er koldt. */
  get name(): string {
    return weatherName(this.id, this.temperature());
  }

  /** Til spilmesterens prompt. */
  describe() {
    return { now: this.id, name: this.name, temperature: Math.round(this.temperature()), snowOnGround: `${Math.round(snowCover(this.days()) * 100)} %`, minutesSinceChange: Math.round((this.now() - this.since) / 60_000), setBy: this.by };
  }

  /** Tilmelder en zone; returnerer en funktion, der afmelder den igen. */
  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

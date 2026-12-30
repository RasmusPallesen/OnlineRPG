import { ABILITIES, ITEMS, isMeleeAbility, weaponOf, type AbilityId } from "@onlinerpg/shared";
import { audioSettings } from "../ui/audioSettings";
import { COMBAT_CUTS } from "./combatFiles";
import type { VoiceFamily } from "./monsterVoices";
import { SoundBank } from "./soundBank";
import { direction } from "./soundscape";
import { spellElement, type SpellElement } from "./spellFx";

/**
 * Kampens lyde: våben, træffere, magi, monstre og niveau op. Filerne er lige høje (se build_combat.py), og styrken
 * bestemmes her. Et slag er to lag: våbnet (snit, slag, klo, pil) og det, målet er lavet af (kød, knogle, sten, plade).
 */

type Files = typeof COMBAT_CUTS;
export type CombatFile = keyof Files;
type GroupOf<F extends CombatFile> = Extract<keyof Files[F], string>;
export type Mood = "alert" | "attack" | "hurt" | "death";
export type Swing = GroupOf<"weapons">;
export type Strike = "blade" | "blunt" | "claw" | "arrow" | "block";
interface Point { x: number; y: number; z: number }

export interface PlayOptions {
  /** Hvor lyden kommer fra; udeladt: midt i hovedet (ens egne lyde). */
  at?: Point;
  gain?: number;
  rate?: number;
  /** Sekunder, før den begynder. */
  delay?: number;
}

/** Så langt væk (m) høres kampen, og så mange lyde spiller højst på én gang. Ens egne kommer altid med. */
const REACH = 42;
const MAX_VOICES = 18;
/** To ens lyde lægges ikke oven i hinanden, når en evne rammer mange på én gang (s). */
const SAME_GAP = 0.045;

/** Styrken efter afstanden: fuld inden for 4 m og væk ved REACH. */
export function falloff(distance: number): number {
  return Math.max(0, 1 - Math.max(0, distance - 4) / (REACH - 4)) ** 1.8;
}

/** Lyden af at svinge eller affyre det, man har i hånden. */
export function swingOf(mainHand: string | undefined | null): Swing {
  const weapon = weaponOf(mainHand);
  if (!mainHand || !weapon) return "fist";
  const model = modelOf(mainHand);
  if (weapon.kind === "ranged") return model.includes("bow") && !model.includes("crossbow") ? "bow" : "crossbow";
  return ITEMS[mainHand]?.twoHanded ? "heavy" : "swing";
}

/** Våbnets del af et slag. Stave slår som en kølle. */
export function strikeOf(mainHand: string | undefined | null, natural = false): Strike {
  const kind = weaponOf(mainHand)?.kind;
  if (kind === "melee") return "blade";
  if (kind === "ranged") return "arrow";
  return natural ? "claw" : "blunt";
}

function modelOf(id: string): string {
  const visual = ITEMS[id]?.visual;
  return visual && "model" in visual ? visual.model : "";
}

const SHOUTS = new Set<AbilityId>(["war_cry", "beast_roar", "taunting_roar", "bloody_roar", "challenge", "enrage", "call_of_blood", "madness", "blood_frenzy"]);
const SHADOWS = new Set<AbilityId>(["vanish", "smoke_bomb", "evade", "shadow_dance", "shadow_cloak", "shadowstep", "disengage", "track"]);
const QUAKES = new Set<AbilityId>(["earthquake", "thunderclap"]);
const SHIELDS = new Set<AbilityId>(["shield_bash", "shield_slam", "shield_throw"]);

/** Hvad der høres, når en evne bliver brugt; træfferne kommer for sig. */
export type AbilitySound =
  | { kind: "swing" }
  | { kind: "shot" | "nova"; element: SpellElement }
  | { kind: "support"; group: "heal" | "buff" | "curse" | "rally" | "shout" | "vanish" }
  | { kind: "quake" };

export function abilitySound(id: AbilityId): AbilitySound {
  const a = ABILITIES[id];
  if (SHOUTS.has(id)) return { kind: "support", group: "shout" };
  if (SHADOWS.has(id)) return { kind: "support", group: "vanish" };
  if (QUAKES.has(id)) return { kind: "quake" };
  if (id === "conjure_torch") return { kind: "shot", element: "fire" };
  if (id === "light_orb") return { kind: "shot", element: "arcane" };
  if (id === "blink") return { kind: "shot", element: "arcane" };
  const element = spellElement(id);
  if (a.kind === "damage") {
    if (!element) return { kind: "swing" };
    return { kind: a.target === "area" ? "nova" : "shot", element };
  }
  if (!element) return { kind: "support", group: "rally" };
  return { kind: "support", group: a.kind === "heal" ? "heal" : a.target === "enemy" ? "curse" : "buff" };
}

/** Våbnets del af træfferen for en evne uden magi. */
export function abilityStrike(id: AbilityId, mainHand: string | undefined | null): Strike {
  if (SHIELDS.has(id)) return "block";
  if (ABILITIES[id].projectile) return "blade";
  return isMeleeAbility(ABILITIES[id]) ? strikeOf(mainHand) : "blunt";
}

interface CastLoop { source: AudioBufferSourceNode; gain: GainNode; out: AudioNode }

export class CombatAudio {
  private ctx: BaseAudioContext | null = null;
  private bank: SoundBank | null = null;
  private master!: GainNode;
  private hall!: GainNode;
  private ears: Point = { x: 0, y: 0, z: 0 };
  private voices = 0;
  private readonly last = new Map<string, { at: number; index: number }>();
  private readonly casts = new Map<string, CastLoop>();

  /** Kaldes hver billede, når lyden er tændt. `indoors` giver krypten og slottet efterklang. */
  update(ctx: BaseAudioContext, ears: Point, indoors: boolean) {
    if (this.ctx !== ctx) this.build(ctx);
    this.ears = ears;
    this.master.gain.setTargetAtTime((audioSettings.getVolume("combat") / 100) ** 1.5, ctx.currentTime, 0.1);
    this.hall.gain.setTargetAtTime(indoors ? 0.35 : 0, ctx.currentTime, 0.5);
  }

  private build(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.bank = new SoundBank(ctx);
    this.casts.clear();
    this.voices = 0;
    this.master = new GainNode(ctx, { gain: 0 });
    // Holder toppen nede, når mange slag falder samtidig.
    const limit = new DynamicsCompressorNode(ctx, { threshold: -14, knee: 10, ratio: 5, attack: 0.003, release: 0.18 });
    this.master.connect(limit).connect(ctx.destination);
    const n = Math.floor(ctx.sampleRate * 1.6);
    const impulse = ctx.createBuffer(2, n, ctx.sampleRate);
    for (const c of [0, 1]) {
      const d = impulse.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < n; i++) {
        soft += (Math.random() * 2 - 1 - soft) * 0.35;
        d[i] = soft * Math.exp((-6 * i) / n);
      }
    }
    this.hall = new GainNode(ctx, { gain: 0 });
    this.master.connect(this.hall).connect(new ConvolverNode(ctx, { buffer: impulse })).connect(limit);
    this.preload("weapons", "impacts", "support", "levelup");
  }

  /** Henter filer på forhånd, så det første slag også kan høres. */
  preload(...files: CombatFile[]) {
    for (const f of files) this.bank?.get(`kamp/${f}`);
  }

  play<F extends CombatFile>(file: F, group: GroupOf<F>, { at, gain = 0.5, rate = 1, delay = 0 }: PlayOptions = {}): boolean {
    const { ctx } = this;
    const buffer = this.bank?.get(`kamp/${file}`);
    if (!ctx || !buffer) return false;
    const away = at ? Math.hypot(at.x - this.ears.x, at.y - this.ears.y, at.z - this.ears.z) : 0;
    const level = gain * falloff(away);
    if (level < 0.01 || (at && this.voices >= MAX_VOICES)) return false;
    const key = `${file}.${group}`;
    const when = ctx.currentTime + delay;
    const before = this.last.get(key);
    if (before && Math.abs(when - before.at) < SAME_GAP) return false;
    const cuts = (COMBAT_CUTS[file] as Record<string, ReadonlyArray<readonly [number, number]>>)[group]!;
    let index = Math.floor(Math.random() * cuts.length);
    if (index === before?.index) index = (index + 1) % cuts.length;
    this.last.set(key, { at: when, index });
    const [start, length] = cuts[index]!;
    // Niveaufanfaren er musik og skal ikke stemmes om.
    const vary = file === "levelup" ? 1 : 0.95 + Math.random() * 0.1;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * vary });
    const volume = new GainNode(ctx, { gain: level * (0.88 + 0.12 * Math.random()) });
    const out = this.route(source, volume, at, away);
    this.voices++;
    source.onended = () => {
      this.voices--;
      out.disconnect();
    };
    source.start(when, start, length);
    return true;
  }

  private route(source: AudioNode, volume: GainNode, at: Point | undefined, away: number): AudioNode {
    const ctx = this.ctx!;
    let out: AudioNode = volume;
    if (at) {
      // Det fjerne er mere dumpt, og kun det, der er et stykke væk, får en tydelig retning.
      const dull = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 16000 - 12000 * Math.min(1, away / REACH), Q: 0.3 });
      source.connect(dull).connect(volume);
      volume.connect((out = direction(ctx, at.x, at.y, at.z)));
    } else source.connect(volume);
    out.connect(this.master);
    return out;
  }

  /** Et slag, der rammer: våbnet og det, målet er lavet af. */
  strike(kind: Strike, material: GroupOf<"impacts">, options: PlayOptions = {}) {
    const { gain = 0.5 } = options;
    this.play("impacts", kind, { ...options, gain });
    this.play("impacts", material, { ...options, gain: gain * 0.7 });
  }

  voice(family: VoiceFamily, mood: Mood, options: PlayOptions) {
    this.play(`mob_${family}`, mood, options);
  }

  /** En formular samles: lyden vokser, til den slippes. */
  startCast(id: string, element: SpellElement, seconds: number, at: Point | undefined, gain = 0.32) {
    this.stopCast(id);
    const { ctx } = this;
    const file = `magic_${element}` as const;
    const buffer = this.bank?.get(`kamp/${file}`);
    if (!ctx || !buffer) return;
    const away = at ? Math.hypot(at.x - this.ears.x, at.y - this.ears.y, at.z - this.ears.z) : 0;
    const level = gain * falloff(away);
    if (level < 0.01) return;
    const [start, length] = COMBAT_CUTS[file].cast[0]!;
    // Løkken begynder et stykke inde; filen fortsætter lidt ind i begyndelsen igen.
    const loopStart = start + 0.2;
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart, loopEnd: loopStart + length });
    const volume = new GainNode(ctx, { gain: 0 });
    const t = ctx.currentTime;
    volume.gain.setValueAtTime(0, t);
    volume.gain.linearRampToValueAtTime(level * 0.45, t + 0.15);
    volume.gain.linearRampToValueAtTime(level, t + Math.max(0.2, seconds));
    source.playbackRate.setValueAtTime(0.94, t);
    source.playbackRate.linearRampToValueAtTime(1.12, t + Math.max(0.2, seconds));
    const out = this.route(source, volume, at, away);
    source.onended = () => out.disconnect();
    source.start(t, loopStart + Math.random() * length);
    // Hvis serverens besked om slutningen går tabt, stopper lyden alligevel.
    source.stop(t + seconds + 1.5);
    this.casts.set(id, { source, gain: volume, out });
  }

  stopCast(id: string) {
    const cast = this.casts.get(id);
    if (!cast || !this.ctx) return;
    this.casts.delete(id);
    const t = this.ctx.currentTime;
    cast.gain.gain.cancelScheduledValues(t);
    cast.gain.gain.setTargetAtTime(0, t, 0.04);
    cast.source.stop(t + 0.25);
  }
}

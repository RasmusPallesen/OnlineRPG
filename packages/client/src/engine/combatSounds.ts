import { ABILITIES, ITEMS, MONSTERS, isAbilityId, isStatusId, weaponOf, type AbilityId, type CombatEvent, type HeavyEvent, type TacticEvent, type MonsterKind, type SpellEvent, type WorkEvent } from "@onlinerpg/shared";
import { CombatAudio, abilitySound, abilityStrike, strikeOf, swingOf, type PlayOptions } from "./combatAudio";
import { monsterVoice, type Material, type MonsterVoice, type VoiceFamily } from "./monsterVoices";
import { TACTIC_ELEMENT, projectileElement, spellElement, type SpellElement } from "./spellFx";

/** Det, lydene skal vide om en figur. */
export interface Fighter {
  id: string;
  type: "player" | "monster";
  level: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  hidden?: boolean;
  target: string;
  monsterKind?: MonsterKind;
  look?: string;
  equipment?: { mainHand?: string; offHand?: string; chest?: string };
  view: { root: { position: { x: number; y: number; z: number } } };
}
type Change = Pick<Fighter, "dead" | "level" | "target">;

/** Andres kamp er svagere end ens egen. */
const OTHERS = 0.6;
/** Monstre inden for så mange meter får deres lyde hentet på forhånd, og inden for den næste kan de brumme for sig selv. */
const PRELOAD_RANGE = 45;
const IDLE_RANGE = 24;
/** Så længe (s) skal der have været fred, før trommen slår igen. */
const PEACE_S = 12;
/** Under denne andel af livet høres hjertet. */
const LOW_HEALTH = 0.25;
/** Mennesker og alfer går ikke og brummer for sig selv. */
const QUIET: ReadonlySet<VoiceFamily> = new Set(["human", "stone"]);

/** Bestemmer, hvilke lyde kampens hændelser giver. Selve afspilningen er i combatAudio.ts. */
export class CombatSounds {
  private readonly voices = new Map<string, MonsterVoice>();
  private clock = 0;
  private lastFight = Number.NEGATIVE_INFINITY;
  private nextIdle = 8;
  private nextBeat = 0;
  private nextLoad = 0;

  constructor(
    private readonly find: (id: string) => Fighter | undefined,
    private readonly me: () => string | undefined,
    private readonly audio = new CombatAudio(),
  ) {}

  update(ctx: BaseAudioContext, fighters: Iterable<Fighter>, ears: { x: number; y: number; z: number }, indoors: boolean, dt: number) {
    this.clock += dt;
    this.audio.update(ctx, ears, indoors);
    const me = this.me();
    const near: Fighter[] = [];
    const load = this.clock >= this.nextLoad;
    if (load) this.nextLoad = this.clock + 1;
    for (const f of fighters) {
      if (f.dead) continue;
      if (f.id === me) this.heartbeat(f);
      if (f.type !== "monster" || f.hidden) continue;
      if (f.target && f.target === me) this.lastFight = this.clock;
      const p = f.view.root.position;
      const away = Math.hypot(p.x - ears.x, p.z - ears.z);
      if (load && away < PRELOAD_RANGE) {
        this.audio.preload(`mob_${this.voiceOf(f).family}`);
        const element = projectileElement(MONSTERS[f.monsterKind ?? ""]?.projectile);
        if (element) this.audio.preload(`magic_${element}`);
        if (MONSTERS[f.monsterKind ?? ""]?.traits?.turns) this.audio.preload("turn");
      }
      if (away < IDLE_RANGE && !f.target && !QUIET.has(this.voiceOf(f).family)) near.push(f);
    }
    if (this.clock < this.nextIdle) return;
    this.nextIdle = this.clock + 9 + Math.random() * 12;
    const one = near[Math.floor(Math.random() * near.length)];
    if (one) this.cry(one, "alert", 0.2, 0.9);
  }

  private heartbeat(self: Fighter) {
    const left = self.hp / Math.max(1, self.maxHp);
    if (left >= LOW_HEALTH || left <= 0 || this.clock < this.nextBeat) return;
    // Hjertet slår hurtigere, jo tættere man er på at dø.
    this.nextBeat = this.clock + 0.65 + left * 1.6;
    this.audio.play("support", "heart", { gain: 0.75 });
  }

  private voiceOf(f: Fighter): MonsterVoice {
    const key = `${f.monsterKind}:${f.look ?? ""}`;
    let v = this.voices.get(key);
    if (!v) {
      const def = MONSTERS[f.monsterKind ?? ""];
      v = def ? monsterVoice(def, f.look) : { family: "wolf", rate: 1, material: "flesh" };
      this.voices.set(key, v);
    }
    return v;
  }

  private cry(f: Fighter, mood: "alert" | "attack" | "hurt" | "death", gain: number, rate = 1, delay = 0) {
    const v = this.voiceOf(f);
    this.audio.voice(v.family, mood, { at: f.view.root.position, gain, rate: v.rate * rate, delay });
  }

  /** Sted og styrke: ens egne lyde er midt i hovedet, og andres kamp er svagere, medmindre den går ud over en selv. */
  private from(f: Fighter, gain: number, involved: boolean, extra: Omit<PlayOptions, "at" | "gain"> = {}): PlayOptions {
    const own = f.id === this.me();
    return { ...extra, at: own ? undefined : f.view.root.position, gain: gain * (own || involved ? 1 : OTHERS) };
  }

  /** Ens egen evne: suset høres med det samme, som animationen. Resten kommer, når serveren har sagt ja. */
  ownAbility(id: AbilityId) {
    const self = this.find(this.me() ?? "");
    if (self && !ABILITIES[id].cast && abilitySound(id).kind === "swing") this.swing(self, id, true);
  }

  private swing(f: Fighter, id: AbilityId | null, involved: boolean) {
    const knife = id && ABILITIES[id].projectile === "knife";
    const kind = knife ? "throw" : swingOf(f.equipment?.mainHand);
    this.audio.play("weapons", kind, this.from(f, 0.3, involved, { delay: kind === "swing" || kind === "fist" ? 0.08 : 0 }));
  }

  /** Nogen angriber (slaget falder først i `landed`). Evner høres i `spell`. */
  attack(ev: CombatEvent, projectile: string | undefined) {
    const f = this.find(ev.s);
    if (!f || (ev.a !== "attack" && ev.a !== "auto")) return;
    const me = this.me();
    const involved = ev.s === me || ev.t === me;
    const element = projectileElement(projectile);
    if (element) this.audio.play(`magic_${element}`, "shot", this.from(f, 0.36, involved));
    else if (projectile === "bolt" && weaponOf(f.equipment?.mainHand)?.kind !== "ranged") this.audio.play("weapons", "crossbow", this.from(f, 0.3, involved));
    else if (ev.m) this.audio.play("weapons", "fist", this.from(f, 0.3, involved, { delay: 0.08 }));
    else this.swing(f, null, involved);
    if (ev.a === "attack" && Math.random() < 0.55) this.cry(f, "attack", involved ? 0.36 : 0.2);
  }

  /** Slaget, pilen eller formularen når frem. */
  landed(ev: CombatEvent, projectile: string | undefined) {
    const target = this.find(ev.t);
    // Gift, blødning og helbredelse over tid tikker uden lyd.
    if (!target || (!isAbilityId(ev.a) && isStatusId(ev.a))) return;
    const me = this.me();
    const involved = ev.s === me || ev.t === me;
    const at = (gain: number, extra?: { rate?: number; delay?: number }) => this.from(target, gain, involved, extra);
    const spell = projectileElement(projectile) ?? (isAbilityId(ev.a) ? spellElement(ev.a) : null);
    if (ev.k === "heal") {
      if (ev.a === "item") this.audio.play("support", "heal", at(0.3));
      else if (projectile) this.audio.play("support", "heal", at(0.4));
      return;
    }
    if (ev.k === "dodge") return void this.audio.play("weapons", "fist", at(0.2, { rate: 1.25 }));
    if (ev.k === "parry" || ev.k === "block") {
      const shield = ev.k === "block" || this.hasShield(target);
      return void this.audio.play("impacts", shield ? "block" : "parry", at(shield ? 0.55 : 0.4));
    }
    if (ev.k === "absorb") return void this.audio.play("impacts", "absorb", at(0.38));
    if (ev.k === "resist") return void this.audio.play("impacts", "absorb", at(0.25, { rate: 0.7 }));
    if (spell) {
      // Uden projektil kommer træfferen sammen med effekten i `spell`.
      if (projectile) this.magicHit(spell, at(0.46));
    } else {
      const source = this.find(ev.s);
      const hand = source?.equipment?.mainHand;
      const natural = source?.type === "monster" && !hand && this.voiceOf(source).family !== "human";
      const kind = isAbilityId(ev.a) ? abilityStrike(ev.a, hand) : ev.m ? "blunt" : projectile === "bolt" ? "arrow" : strikeOf(hand, natural);
      const heavy = !!hand && !!ITEMS[hand]?.twoHanded && kind === "blade";
      this.audio.strike(kind, this.materialOf(target), at(heavy ? 0.52 : 0.44, { rate: heavy ? 0.86 : 1 }));
    }
    if (target.type === "monster" && !target.dead && !ev.kill && Math.random() < 0.4) this.cry(target, "hurt", involved ? 0.34 : 0.18, 1, 0.04);
  }

  private magicHit(element: SpellElement, options: PlayOptions) {
    this.audio.play(`magic_${element}`, "hit", options);
  }

  materialOf(f: Fighter): Material {
    if (f.type === "monster") return this.voiceOf(f).material;
    const type = ITEMS[f.equipment?.chest ?? ""]?.armorType;
    return type === "plate" || type === "mail" ? "armor" : "flesh";
  }

  private hasShield(f: Fighter): boolean {
    const visual = ITEMS[f.equipment?.offHand ?? ""]?.visual;
    return !!visual && "model" in visual && visual.model.includes("shield");
  }

  /** En formular begynder, afbrydes eller slippes, eller en evne bliver brugt. */
  spell(ev: SpellEvent) {
    const f = this.find(ev.s);
    const element = spellElement(ev.a);
    const me = this.me();
    const own = ev.s === me;
    if (ev.p === "cast") {
      if (f && element) this.audio.startCast(ev.s, element, ev.d ?? 1, own ? undefined : f.view.root.position, own ? 0.3 : 0.3 * OTHERS);
      return;
    }
    this.audio.stopCast(ev.s);
    if (ev.p !== "fire" || !f) return;
    const involved = own || !!(me && ev.t?.includes(me));
    const sound = abilitySound(ev.a);
    const ability = ABILITIES[ev.a];
    if (sound.kind === "swing") {
      if (!own || ability.cast) this.swing(f, ev.a, involved);
    } else if (sound.kind === "quake") {
      this.audio.play("impacts", "fall", this.from(f, 0.6, involved, { rate: 0.7, delay: 0.2 }));
      this.audio.play("impacts", "stone", this.from(f, 0.5, involved, { rate: 0.75, delay: 0.22 }));
    } else if (sound.kind === "support") {
      // Et helbredende projektil klinger først, når det når frem (`landed`).
      if (!(ability.kind === "heal" && ability.projectile)) this.audio.play("support", sound.group, this.from(f, 0.4, involved));
    } else {
      this.audio.play(`magic_${sound.element}`, "shot", this.from(f, 0.4, involved));
      if (sound.kind === "nova") this.magicHit(sound.element, this.from(f, 0.5, involved, { rate: 0.82, delay: 0.08 }));
      else if (ability.kind === "damage" && !ability.projectile) {
        const first = (ev.t ?? []).map(this.find).find((t) => t && t !== f);
        if (first) this.magicHit(sound.element, this.from(first, 0.46, involved, { delay: 0.12 }));
      }
    }
  }

  /** Kaldes, før en figurs nye tilstand gemmes: opdager død, niveau op og et monster, der får øje på nogen. */
  changed(f: Fighter, next: Change) {
    const me = this.me();
    const own = f.id === me;
    if (next.dead && !f.dead) {
      if (f.type === "monster") {
        this.cry(f, "death", 0.45, 1, 0.12);
        this.audio.play("impacts", "fall", { at: f.view.root.position, gain: 0.3, rate: this.voiceOf(f).rate, delay: 0.8 });
      } else {
        this.audio.play("impacts", "fall", this.from(f, 0.4, false, { delay: 0.7 }));
        if (own) this.audio.play("support", "death", { gain: 0.6 });
      }
      this.audio.stopCast(f.id);
    }
    if (f.type === "player") {
      if (!own && next.level > f.level) this.audio.play("levelup", "own", { at: f.view.root.position, gain: 0.35 });
      return;
    }
    if (f.target || !next.target || next.dead || f.hidden) return;
    const onMe = next.target === me;
    this.cry(f, "alert", onMe ? 0.45 : 0.25);
    if (!onMe) return;
    if (this.clock - this.lastFight > PEACE_S) this.audio.play("support", "danger", { gain: 0.4 });
    this.lastFight = this.clock;
  }

  /** Et tungt angreb: monstret råber, når det løfter våbnet, og jorden giver sig, når det falder. */
  heavy(ev: HeavyEvent) {
    const f = this.find(ev.m);
    if (!f) return;
    const involved = f.target === this.me();
    if (ev.p === "start") this.cry(f, "attack", involved ? 0.55 : 0.35, 0.85);
    else if (ev.p === "stop") this.cry(f, "hurt", involved ? 0.5 : 0.3, 0.9);
    else {
      this.audio.play("impacts", "fall", this.from(f, 0.6, involved, { rate: 0.7 }));
      this.audio.play("impacts", "stone", this.from(f, 0.45, involved, { rate: 0.75 }));
    }
  }

  /** Et bidt menneske bliver til en varulv foran én. Lyden går forud for andre skrig. */
  turned(f: Fighter) {
    this.audio.play("turn", "wolf", { at: f.view.root.position, gain: f.target === this.me() ? 0.75 : 0.6 });
  }

  /** Et slag får nogen til at vakle (6.157): et dybt dunk og et støn oven i selve slaget. */
  staggered(f: Fighter, involved: boolean) {
    this.audio.play("impacts", "fall", this.from(f, 0.4, involved, { rate: 1.25 }));
    if (f.type === "monster") this.cry(f, "hurt", involved ? 0.5 : 0.25, 0.85, 0.05);
  }

  /** Et monster kaster en formular for gruppen (6.151), eller bossen bliver knækket (6.152). */
  tactic(ev: TacticEvent) {
    const f = this.find(ev.m);
    if (!f) return;
    const me = this.me();
    const involved = f.target === me || !!(me && ev.t?.includes(me));
    const element = ev.kind && TACTIC_ELEMENT[ev.kind];
    if (ev.p === "cast" && element) this.audio.startCast(ev.m, element, ev.d ?? 1, f.view.root.position, 0.3);
    else if (ev.p === "say") this.cry(f, "attack", 0.3);
    else if (ev.p === "threat") this.cry(f, "alert", involved ? 0.55 : 0.3, 0.85);
    else this.audio.stopCast(ev.m);
    if (ev.p === "done") this.audio.play("support", ev.kind === "control" ? "curse" : ev.kind === "heal" ? "heal" : "buff", this.from(f, 0.4, involved));
    else if (ev.p === "stop" && ev.by) this.cry(f, "hurt", involved ? 0.5 : 0.3, 0.95);
    else if (ev.p === "break") {
      this.cry(f, "hurt", 0.6, 0.75);
      this.audio.play("impacts", "stone", this.from(f, 0.6, true, { rate: 0.6 }));
      this.audio.play("impacts", "parry", this.from(f, 0.5, true, { rate: 0.6 }));
    }
  }

  /** Arbejdet i fagene (6.161): slaget høres, når hammeren eller hakken falder. En klar klang røber en åre. */
  work(ev: WorkEvent, delay: number) {
    const f = this.find(ev.s);
    if (!f) return;
    const play = (group: "stone" | "parry" | "blunt" | "blade" | "bone" | "fall", gain: number, rate: number, later = delay) => this.audio.play("impacts", group, this.from(f, gain, false, { rate, delay: later }));
    const fire = (group: "shot" | "hit", gain: number, rate: number) => this.audio.play("magic_fire", group, this.from(f, gain, false, { rate }));
    switch (ev.a) {
      case "knock": {
        const clear = ev.clear ?? 0;
        play("stone", 0.5 - 0.2 * clear, 0.8);
        if (clear > 0) play("parry", 0.05 + 0.4 * clear ** 2, 1.2 + 0.6 * clear, delay + 0.05);
        break;
      }
      case "dig": play("stone", 0.6, 0.85); break;
      case "split": play("stone", 0.4, 1.25); break;
      case "shore": play("blunt", 0.4, 0.8); break;
      case "listen": play("stone", 0.25, 1.1); break;
      case "collapse":
        play("stone", 0.7, 0.55);
        play("fall", 0.7, 0.6, delay + 0.15);
        break;
      case "heat": fire("hit", 0.3, 0.7); break;
      case "hard": play("parry", 0.55, 0.75); break;
      case "soft": play("parry", 0.32, 1.1); break;
      case "water": fire("shot", 0.45, 1.6); break;
      case "oil": fire("shot", 0.3, 1.1); break;
      case "edge": play("blade", 0.35, 1.3); break;
      case "gather":
        if (ev.craft === "woodworking") play("blunt", 0.45, 1.15);
        else play("blade", 0.12, 1.7);
        break;
      case "broken": play("bone", 0.5, 1); break;
      case "bench":
      case "finished":
        if (ev.craft === "woodworking") play("blunt", 0.25, 1.4);
        else if (ev.craft === "jewelcrafting") play("parry", 0.14, 2);
        else if (ev.craft === "tailoring") play("blade", 0.12, 1.5);
        else if (ev.craft === "runecraft") this.audio.play("magic_fire", "shot", this.from(f, 0.12, false, { rate: 1.9 }));
        else fire("hit", 0.16, 1.2);
        break;
      case "crack":
        play("parry", 0.5, 1.7);
        play("bone", 0.6, 0.8, delay + 0.05);
    }
  }

  levelUp() {
    this.audio.play("levelup", "own", { gain: 0.8 });
  }

  gone(id: string) {
    this.audio.stopCast(id);
  }
}

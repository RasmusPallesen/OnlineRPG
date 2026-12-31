import {
  ITEMS, MAX_RUNES, RUNE_LOW_REST, RUNE_REST, RUNE_WHENS, WILD_TURNS, formulaEffect, levelPowerMultiplier, runeForce, wildChance, wildTurn,
  type AbilityDef, type EquipSlot, type Formula, type Rune, type RuneWhen, type StatusId, type WildTurn,
} from "@onlinerpg/shared";
import type { MonsterEntity } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";

/** Det, runerne skal bruge fra kampen. */
interface Host {
  readonly time: number;
  hurt(player: PlayerEntity, target: MonsterEntity, amount: number): void;
  heal(player: PlayerEntity, amount: number): void;
  status(player: PlayerEntity, to: PlayerEntity | MonsterEntity, id: StatusId, value: number, seconds: number): void;
  /** Den nærmeste fjende, der allerede kæmper med spilleren. */
  foe(player: PlayerEntity): MonsterEntity | null;
  tell(id: string, text: string): void;
}

/** Skade, helbredelse og skjold for en jævn, tam rune på niveau 1; de vokser med niveauet som evnerne. */
const EMBER = 7;
const FROST = 3;
const LIFE = 7;
const STONE = 13;

/** Runerne på det, spilleren har på, i den rækkefølge de sidder (6.163). */
export const wornRunes = (player: PlayerEntity): Rune[] => {
  const out: Rune[] = [];
  for (const [slot, made] of Object.entries(player.inventory.made)) if (made?.rune && ITEMS[player.inventory.equipment[slot as EquipSlot] ?? ""] && out.length < MAX_RUNES) out.push(made.rune);
  return out;
};

/** Runerne på udstyret og vildskaben i de formularer, der er skrevet om. */
export class Runes {
  constructor(
    private readonly host: Host,
    private readonly random: () => number,
  ) {}

  trigger(player: PlayerEntity, when: RuneWhen, target: MonsterEntity | null) {
    if (player.runes.length === 0 || player.state.dead) return;
    const now = this.host.time;
    const low = when === "low";
    if (low ? now < player.runeLowAt : now < player.runeReadyAt) return;
    for (const rune of player.runes) {
      if (rune.when !== when || this.random() >= RUNE_WHENS[when].chance) continue;
      if (low) player.runeLowAt = now + RUNE_LOW_REST;
      else player.runeReadyAt = now + RUNE_REST;
      // Det, der sker sjældent, må gerne kunne mærkes.
      const force = runeForce(rune) * (low ? 3 : when === "kill" ? 1.4 : 1);
      if (this.random() < wildChance(rune.wild)) this.wild(player, wildTurn(this.random()), () => this.work(player, rune, force, target), force);
      else this.work(player, rune, force, target);
      return;
    }
  }

  /** En formular, der er skrevet vildt, løber af og til af med en. */
  cast(player: PlayerEntity, formula: Formula | undefined) {
    if (formula && this.random() < wildChance(formula.wild) * 0.4) this.wild(player, wildTurn(this.random()), () => this.host.heal(player, this.size(player, LIFE)), 1);
  }

  private size(player: PlayerEntity, base: number): number {
    return Math.max(1, Math.round(base * levelPowerMultiplier(player.state.level)));
  }

  private work(player: PlayerEntity, rune: Rune, force: number, target: MonsterEntity | null) {
    const foe = target?.alive ? target : this.host.foe(player);
    switch (rune.what) {
      case "ember":
        if (foe) this.host.hurt(player, foe, this.size(player, EMBER * force));
        break;
      case "frost":
        if (!foe) break;
        this.host.status(player, foe, "slowed", 0, 2 + force);
        this.host.hurt(player, foe, this.size(player, FROST * force));
        break;
      case "life":
        this.host.heal(player, this.size(player, LIFE * force));
        break;
      case "spirit": {
        const s = player.state;
        s.resource = Math.min(s.maxResource, s.resource + Math.round(s.maxResource * 0.05 * force));
        break;
      }
      case "stone":
        this.host.status(player, player, "barrier", this.size(player, STONE * force), 8);
        break;
      case "wind":
        this.host.status(player, player, "swiftness", 0, 2.5 * force);
    }
  }

  private wild(player: PlayerEntity, turn: WildTurn, work: () => void, force: number) {
    this.host.tell(player.id, WILD_TURNS[turn].text);
    if (turn === "double") {
      work();
      work();
    } else if (turn === "shield") this.host.status(player, player, "barrier", this.size(player, STONE * 1.5 * force), 8);
    else if (turn === "wind") this.host.status(player, player, "swiftness", 0, 5);
    // Den bider, men den dræber aldrig sin bærer.
    else if (turn === "bite") player.state.hp = Math.max(1, player.state.hp - Math.round(player.state.maxHp * 0.04));
  }
}

export const formulaOf = (player: PlayerEntity, ability: AbilityDef) => formulaEffect(player.skills.formulas?.[ability.id]);

import {
  CharacterBody,
  PlayerState,
  playerMaxHp,
  type AbilityId,
  type CharacterModel,
  type SequencedInput,
} from "@onlinerpg/shared";

/** Hvor mange simuleringstrin en spiller må "spare op" (se ZoneWorld.tickPlayer). */
export const MAX_STEP_CREDIT = 8;

export interface PlayerInit {
  name: string;
  model: CharacterModel;
  level: number;
  xp: number;
}

/** En spiller i zonen: synkroniseret state, fysik og serverens egen bogføring. */
export class PlayerEntity {
  readonly state = new PlayerState();

  // Bevægelse
  queue: SequencedInput[] = [];
  lastReceivedSeq = 0;
  credit = MAX_STEP_CREDIT;
  ticksWithoutInput = 0;

  // Kamp (tider i zonens sekunder)
  gcdUntil = 0;
  readonly cooldowns = new Map<AbilityId, number>();
  lastCombatAt = -Infinity;
  diedAt = 0;
  /** Brøkdele af regenererede livspoint, der endnu ikke er lagt til. */
  regenPool = 0;

  constructor(
    readonly id: string,
    readonly model: CharacterModel,
    readonly body: CharacterBody,
    init: PlayerInit,
  ) {
    const s = this.state;
    s.name = init.name;
    s.model = init.model;
    s.ack = 0;
    s.level = init.level;
    s.xp = init.xp;
    s.maxHp = playerMaxHp(init.level);
    s.hp = s.maxHp;
    s.dead = false;
    this.syncFromBody();
  }

  get alive(): boolean {
    return !this.state.dead;
  }

  /** Kopierer fysikkens tilstand over i den synkroniserede state. */
  syncFromBody() {
    const b = this.body.state;
    const s = this.state;
    s.x = b.x;
    s.y = b.y;
    s.z = b.z;
    s.rotY = b.rotY;
    s.vy = b.vy;
    s.grounded = b.grounded;
    s.locomotion = b.locomotion;
  }
}

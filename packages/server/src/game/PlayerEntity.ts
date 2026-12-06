import {
  CharacterBody,
  Inventory,
  PlayerState,
  QuestLog,
  playerMaxHp,
  type AbilityId,
  type CharacterModel,
  type InventoryData,
  type QuestLogData,
  type ItemStats,
  type SequencedInput,
} from "@onlinerpg/shared";

/** Hvor mange simuleringstrin en spiller må "spare op" (se ZoneWorld.tickPlayer). */
export const MAX_STEP_CREDIT = 8;

export interface PlayerInit {
  name: string;
  model: CharacterModel;
  level: number;
  xp: number;
  inventory: InventoryData;
  quests: QuestLogData;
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
  potionReadyAt = 0;

  // Udstyr
  readonly inventory: Inventory;
  /** Bonusser fra det man har på (opdateres af applyEquipment). */
  stats: ItemStats = { power: 0, armor: 0, health: 0 };

  readonly quests: QuestLog;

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
    s.dead = false;
    this.inventory = new Inventory(init.inventory, init.model);
    this.quests = new QuestLog(init.quests);
    this.applyEquipment();
    s.hp = s.maxHp;
    this.syncFromBody();
  }

  /**
   * Genberegner bonusser, max livspoint og det synlige udstyr efter en
   * ændring i udstyr eller niveau. Livspoint over det nye max skæres af.
   */
  applyEquipment() {
    const s = this.state;
    const eq = this.inventory.equipment;
    this.stats = this.inventory.stats();
    s.maxHp = playerMaxHp(s.level) + this.stats.health;
    s.hp = Math.min(s.hp, s.maxHp);
    s.mainHand = eq.mainHand ?? "";
    s.offHand = eq.offHand ?? "";
    s.head = eq.head ?? "";
    s.chest = eq.chest ?? "";
    s.legs = eq.legs ?? "";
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

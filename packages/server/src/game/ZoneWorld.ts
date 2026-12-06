import {
  ABILITIES,
  CLASS_ABILITIES,
  COOLDOWN_TOLERANCE,
  CharacterBody,
  EMPTY_INPUT,
  GLOBAL_COOLDOWN,
  MONSTER_CORPSE_SECONDS,
  MONSTER_ID_PREFIX,
  MONSTER_RESPAWN_SECONDS,
  OUT_OF_COMBAT_SECONDS,
  RANGE_TOLERANCE,
  RESPAWN_DELAY_SECONDS,
  SIM_DT,
  addXp,
  decodeInputPacket,
  isAbilityId,
  levelPowerMultiplier,
  monsterSpawnPoints,
  playerMaxHp,
  rollAmount,
  terrainHeight,
  xpForKill,
  type AbilityRejectReason,
  type CombatEvent,
  type MonsterSpawnPoint,
  type XpEvent,
  type ZonePhysics,
  type ZoneState,
} from "@onlinerpg/shared";
import { MonsterEntity, type MonsterWorld } from "./MonsterEntity";
import { MAX_STEP_CREDIT, PlayerEntity, type PlayerInit } from "./PlayerEntity";

/** Max input der behandles pr. spiller pr. tick (indhentning efter jitter). */
const MAX_STEPS_PER_TICK = 3;
/** Max input i kø pr. spiller; ældre droppes, hvis klienten sender for mange. */
const MAX_QUEUED_INPUTS = 30;
/**
 * Efter så mange tick (0,5 s) uden input falder en spiller i luften videre af
 * sig selv (fx skjult fane). Holdes højt, så almindelige hak i klientens
 * framerate ikke får serveren til at simulere noget klienten ikke selv gjorde.
 */
const STARVATION_TICKS = 30;
/** Radius omkring startpladsen hvor nye og genopståede spillere placeres. */
export const SPAWN_RADIUS = 6;
/** Livspoint pr. sekund (andel af max) i og uden for kamp. */
const REGEN_IN_COMBAT = 0.005;
const REGEN_OUT_OF_COMBAT = 0.04;
/** Højde over fødderne hvor sigtelinjer måles fra (brysthøjde). */
const EYE_HEIGHT = 1.3;

/** Det zonen fortæller omverdenen (rummet sender det videre til klienterne). */
export interface ZoneEvents {
  combat(event: CombatEvent): void;
  xp(playerId: string, event: XpEvent): void;
  /** En systembesked til alle i zonen (vises i chatten). */
  announce(text: string): void;
}

interface SpawnSlot {
  point: MonsterSpawnPoint;
  monster: MonsterEntity | null;
  respawnAt: number;
}

export type Position = { x: number; y: number; z: number; rotY: number };

/**
 * Hele simuleringen af én zone: spillernes bevægelse, monstre og kamp.
 * Kender ikke til netværk eller database, så den kan testes direkte.
 * Ændringer skrives i `state`, som Colyseus synkroniserer til klienterne.
 */
export class ZoneWorld implements MonsterWorld {
  /** Zonens tid i sekunder (tæller kun op, når der tickes). */
  time = 0;
  readonly playersById = new Map<string, PlayerEntity>();
  readonly monstersById = new Map<string, MonsterEntity>();
  private readonly slots: SpawnSlot[];
  private nextMonsterId = 1;

  constructor(
    readonly physics: ZonePhysics,
    readonly state: ZoneState,
    private readonly events: ZoneEvents,
    spawnPoints: MonsterSpawnPoint[] = monsterSpawnPoints(),
    private readonly random: () => number = Math.random,
  ) {
    this.slots = spawnPoints.map((point) => ({ point, monster: null, respawnAt: 0 }));
    for (const slot of this.slots) this.spawnMonster(slot);
  }

  // --- MonsterWorld ---

  players(): Iterable<PlayerEntity> {
    return this.playersById.values();
  }

  player(id: string): PlayerEntity | undefined {
    return this.playersById.get(id);
  }

  hasLineOfSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
    const origin = { x: from.x, y: from.y + EYE_HEIGHT, z: from.z };
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5) return true;
    const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
    const hit = this.physics.castRayStatic(origin, dir, dist);
    return hit === null || hit >= dist - 0.3;
  }

  monsterAttack(monster: MonsterEntity, target: PlayerEntity) {
    const amount = rollAmount(monster.def.damage, 1, this.random);
    target.state.hp = Math.max(0, target.state.hp - amount);
    target.lastCombatAt = this.time;
    const kill = target.state.hp === 0;
    this.events.combat({ s: monster.id, t: target.id, a: "attack", v: amount, k: "damage", kill });
    if (kill) this.killPlayer(target, monster.def.name);
  }

  // --- Spillere ---

  addPlayer(id: string, init: PlayerInit, position: Position | null): PlayerEntity {
    const pos = position ?? this.randomSpawnPosition();
    const body = new CharacterBody(this.physics, pos.x, pos.z, pos.rotY);
    // Lidt over den gemte højde, så figuren ikke starter inde i jorden.
    if (position) body.setPosition(pos.x, pos.y + 0.05, pos.z);
    const player = new PlayerEntity(id, init.model, body, init);
    this.playersById.set(id, player);
    this.state.players.set(id, player.state);
    return player;
  }

  removePlayer(id: string): PlayerEntity | undefined {
    const player = this.playersById.get(id);
    if (!player) return undefined;
    this.playersById.delete(id);
    this.state.players.delete(id);
    for (const m of this.monstersById.values()) m.forget(id);
    player.body.dispose();
    return player;
  }

  /** Hvor spilleren skal gemmes. En død spiller gemmes ved startpladsen. */
  savePosition(player: PlayerEntity): Position {
    if (player.state.dead) return { x: 0, y: terrainHeight(0, 0), z: 0, rotY: 0 };
    const { x, y, z, rotY } = player.body.state;
    return { x, y, z, rotY };
  }

  receiveInput(id: string, packet: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const inputs = decodeInputPacket(packet, player.lastReceivedSeq);
    if (inputs.length === 0) return;
    player.lastReceivedSeq = inputs[inputs.length - 1]!.seq;
    player.queue.push(...inputs);
    if (player.queue.length > MAX_QUEUED_INPUTS) player.queue.splice(0, player.queue.length - MAX_QUEUED_INPUTS);
  }

  /**
   * Bruger en evne. Returnerer null ved succes, ellers hvorfor den blev afvist.
   */
  useAbility(id: string, abilityId: unknown, targetId: unknown): AbilityRejectReason | null {
    const player = this.playersById.get(id);
    if (!player) return "unknown";
    if (!isAbilityId(abilityId) || !CLASS_ABILITIES[player.model].includes(abilityId)) return "unknown";
    if (player.state.dead) return "dead";
    const ability = ABILITIES[abilityId];
    const now = this.time + COOLDOWN_TOLERANCE;
    if (now < player.gcdUntil || now < (player.cooldowns.get(abilityId) ?? 0)) return "cooldown";

    const power = levelPowerMultiplier(player.state.level);
    const amount = rollAmount(ability.power, power, this.random);

    if (ability.kind === "heal") {
      const s = player.state;
      const healed = Math.min(amount, s.maxHp - s.hp);
      s.hp += healed;
      this.startCooldown(player, abilityId, ability.cooldown);
      this.events.combat({ s: id, t: id, a: abilityId, v: healed, k: "heal" });
      return null;
    }

    const target = typeof targetId === "string" ? this.monstersById.get(targetId) : undefined;
    if (!target || !target.alive || target.evading) return "target";
    const p = player.body.state;
    const m = target.body.state;
    if (Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) > ability.range + RANGE_TOLERANCE) return "range";
    if (!this.hasLineOfSight(p, m)) return "sight";

    this.startCooldown(player, abilityId, ability.cooldown);
    player.lastCombatAt = this.time;
    const killed = target.takeDamage(amount, id, this.time);
    this.events.combat({ s: id, t: target.id, a: abilityId, v: amount, k: "damage", kill: killed });
    if (killed) this.rewardKill(target);
    return null;
  }

  /** Genopstår ved startpladsen med fulde livspoint. */
  respawn(id: string): boolean {
    const player = this.playersById.get(id);
    if (!player || !player.state.dead) return false;
    if (this.time - player.diedAt < RESPAWN_DELAY_SECONDS) return false;
    const pos = this.randomSpawnPosition();
    player.body.setPosition(pos.x, terrainHeight(pos.x, pos.z) + 0.05, pos.z);
    player.state.dead = false;
    player.state.hp = player.state.maxHp;
    player.regenPool = 0;
    player.syncFromBody();
    return true;
  }

  // --- Simulering ---

  /** Ét fast simuleringstrin (SIM_DT) for hele zonen. */
  tick() {
    this.time += SIM_DT;
    for (const player of this.playersById.values()) {
      this.tickPlayer(player);
      this.regenerate(player);
    }
    for (const monster of this.monstersById.values()) monster.update(this, SIM_DT);
    this.updateSpawns();
  }

  private tickPlayer(player: PlayerEntity) {
    player.credit = Math.min(player.credit + 1, MAX_STEP_CREDIT);
    let steps = 0;
    while (player.queue.length > 0 && player.credit >= 1 && steps < MAX_STEPS_PER_TICK) {
      const input = player.queue.shift()!;
      // En død spiller står stille; klienten forudsiger på samme måde.
      player.body.step(player.state.dead ? { ...EMPTY_INPUT, yaw: player.body.state.rotY } : input);
      player.state.ack = input.seq;
      player.credit -= 1;
      steps++;
    }

    if (steps > 0) {
      player.ticksWithoutInput = 0;
    } else if (++player.ticksWithoutInput > STARVATION_TICKS && !player.body.state.grounded) {
      // Klienten sender ikke input (fx skjult fane): lad tyngdekraften virke.
      player.body.step({ ...EMPTY_INPUT, yaw: player.body.state.rotY });
    }

    if (steps > 0 || player.ticksWithoutInput > STARVATION_TICKS) player.syncFromBody();
  }

  private regenerate(player: PlayerEntity) {
    const s = player.state;
    if (s.dead || s.hp >= s.maxHp) return;
    const rate = this.time - player.lastCombatAt > OUT_OF_COMBAT_SECONDS ? REGEN_OUT_OF_COMBAT : REGEN_IN_COMBAT;
    player.regenPool += s.maxHp * rate * SIM_DT;
    const whole = Math.floor(player.regenPool);
    if (whole > 0) {
      player.regenPool -= whole;
      s.hp = Math.min(s.maxHp, s.hp + whole);
    }
  }

  private startCooldown(player: PlayerEntity, abilityId: keyof typeof ABILITIES, cooldown: number) {
    player.gcdUntil = this.time + GLOBAL_COOLDOWN;
    if (cooldown > 0) player.cooldowns.set(abilityId, this.time + cooldown);
  }

  private killPlayer(player: PlayerEntity, killerName: string) {
    player.state.dead = true;
    player.diedAt = this.time;
    for (const m of this.monstersById.values()) m.forget(player.id);
    this.events.announce(`${player.state.name} blev dræbt af ${killerName}.`);
  }

  /** Alle der har gjort skade på monstret, får fuld erfaring (samarbejde skal kunne betale sig). */
  private rewardKill(monster: MonsterEntity) {
    for (const playerId of monster.threat.keys()) {
      const player = this.playersById.get(playerId);
      if (!player) continue;
      const s = player.state;
      const gained = xpForKill(monster.def.xp, monster.def.level, s.level);
      const result = addXp(s.level, s.xp, gained);
      s.xp = result.xp;
      const event: XpEvent = { gained, from: monster.def.name };
      if (result.levelsGained > 0) {
        s.level = result.level;
        s.maxHp = playerMaxHp(result.level);
        s.hp = s.maxHp;
        event.levelUp = result.level;
        this.events.announce(`${s.name} er nu niveau ${result.level}!`);
      }
      this.events.xp(playerId, event);
    }
  }

  private updateSpawns() {
    for (const slot of this.slots) {
      const m = slot.monster;
      if (m && !m.alive && this.time - m.diedAt >= MONSTER_CORPSE_SECONDS) {
        this.removeMonster(m);
        slot.monster = null;
        slot.respawnAt = m.diedAt + MONSTER_RESPAWN_SECONDS;
      } else if (!m && this.time >= slot.respawnAt) {
        this.spawnMonster(slot);
      }
    }
  }

  private spawnMonster(slot: SpawnSlot) {
    const { point } = slot;
    const id = `${MONSTER_ID_PREFIX}${this.nextMonsterId++}`;
    const body = new CharacterBody(this.physics, point.x, point.z, point.rotY);
    const monster = new MonsterEntity(id, point, body, this.time);
    slot.monster = monster;
    this.monstersById.set(id, monster);
    this.state.monsters.set(id, monster.state);
  }

  private removeMonster(monster: MonsterEntity) {
    this.monstersById.delete(monster.id);
    this.state.monsters.delete(monster.id);
    monster.body.dispose();
  }

  private randomSpawnPosition(): Position {
    const angle = this.random() * Math.PI * 2;
    const r = this.random() * SPAWN_RADIUS;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    return { x, y: terrainHeight(x, z), z, rotY: this.random() * Math.PI * 2 - Math.PI };
  }

  dispose() {
    for (const p of this.playersById.values()) p.body.dispose();
    for (const m of this.monstersById.values()) m.body.dispose();
    this.playersById.clear();
    this.monstersById.clear();
  }
}

import {
  ABILITIES,
  CLASS_ABILITIES,
  COOLDOWN_TOLERANCE,
  CHARACTER,
  CharacterBody,
  NavGrid,
  NPCS,
  QUESTS,
  QUEST_PROBLEM_TEXT,
  buyPrice,
  inNpcRange,
  isItemId,
  isNpcId,
  isQuestId,
  rewardItems,
  sellPrice,
  type NpcDef,
  type QuestAction,
  type ShopAction,
  EMPTY_INPUT,
  EQUIP_SLOTS,
  GLOBAL_COOLDOWN,
  INVENTORY_PROBLEM_TEXT,
  Inventory,
  ITEMS,
  LOOT_RANGE,
  MONSTER_LOOT_CORPSE_SECONDS,
  POTION_COOLDOWN,
  MONSTER_CORPSE_SECONDS,
  MONSTER_ID_PREFIX,
  GATES,
  MONSTER_RESPAWN_SECONDS,
  type Progress,
  describeRequirements,
  gateInRange,
  meets,
  npcAvailable,
  shopEntries,
  unmet,
  OUT_OF_COMBAT_SECONDS,
  RANGE_TOLERANCE,
  RESPAWN_DELAY_SECONDS,
  SIM_DT,
  UNARMED_DAMAGE_FACTOR,
  isMeleeAbility,
  addXp,
  armorReduction,
  decodeInputPacket,
  isMeleeMonster,
  isAbilityId,
  levelPowerMultiplier,
  monsterSpawnPoints,
  rollAmount,
  rollLoot,
  rollMonsterGear,
  terrainHeight,
  xpForKill,
  groupKillXp,
  GROUP_SHARE_RANGE,
  canLoot,
  isRollable,
  rollGold,
  rollOff,
  splitEvenly,
  type AbilityRejectReason,
  type CombatEvent,
  type EquipSlot,
  type InventoryAction,
  type ItemStack,
  type LootAvailable,
  type Received,
  type MonsterSpawnPoint,
  type XpEvent,
  type ZonePhysics,
  type ZoneState,
  ENERGY_REGEN_IN_COMBAT,
  ENERGY_REGEN_OUT_OF_COMBAT,
  MANA_REGEN_IN_COMBAT,
  MANA_REGEN_OUT_OF_COMBAT,
  spendPoints,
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
  /** Spillerens taske eller udstyr er ændret (rummet sender den nye taske). */
  inventory(playerId: string): void;
  /** Et lig har fået, eller mistet, bytte til spilleren. */
  loot(playerId: string, event: LootAvailable): void;
  /** Spilleren samlede noget op. */
  received(playerId: string, event: Received): void;
  /** En kort besked til én spiller (fx "Din taske er fuld."). */
  notice(playerId: string, text: string): void;
  /** En systembesked i chatten til nogle få spillere (fx en gruppe). */
  chat(playerIds: readonly string[], text: string): void;
  /** Spillerens quests er ændret (rummet sender den nye questlog). */
  quests(playerId: string): void;
  /** Spillerens fordelte attributpoint er ændret. */
  attributes(playerId: string): void;
}

/** Det der ligger på et lig til én bestemt spiller. */
interface LootBag {
  gold: number;
  items: ItemStack[];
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
const navGrids = new WeakMap<ZonePhysics, NavGrid>();

export class ZoneWorld implements MonsterWorld {
  /** Zonens tid i sekunder (tæller kun op, når der tickes). */
  time = 0;
  readonly playersById = new Map<string, PlayerEntity>();
  readonly monstersById = new Map<string, MonsterEntity>();
  private readonly slots: SpawnSlot[];
  /** Døde monstre, der stadig ligger (og evt. har bytte). */
  private readonly corpses = new Set<MonsterEntity>();
  /** Bytte pr. lig pr. spiller: monster-id → spiller-id → bytte. */
  private readonly loot = new Map<string, Map<string, LootBag>>();
  private nextMonsterId = 1;

  constructor(
    readonly physics: ZonePhysics,
    readonly state: ZoneState,
    private readonly events: ZoneEvents,
    spawnPoints: MonsterSpawnPoint[] = monsterSpawnPoints(),
    private readonly random: () => number = Math.random,
    /** Hvem der er i gruppe med hvem (sessionId'er); tomt = alle spiller alene. */
    private readonly groups: { membersOf(playerId: string): string[] } = { membersOf: () => [] },
  ) {
    this.slots = spawnPoints.map((point) => ({ point, monster: null, respawnAt: 0 }));
    for (const slot of this.slots) this.spawnMonster(slot);
  }

  // --- MonsterWorld ---

  /** Vejfinding rundt om bygninger (bygges én gang pr. kollisionsverden). */
  get nav(): NavGrid {
    let nav = navGrids.get(this.physics);
    if (!nav) {
      nav = new NavGrid(this.physics.layout);
      navGrids.set(this.physics, nav);
    }
    return nav;
  }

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
    target.lastCombatAt = this.time;
    // Agilitet: en chance for at undvige helt, og med et våben i hånden for at parere.
    const avoid = this.random();
    const { dodge, parry } = target.character;
    if (avoid < dodge + parry) {
      const k = avoid < dodge ? "dodge" : "parry";
      this.events.combat({ s: monster.id, t: target.id, a: "attack", v: 0, k });
      return;
    }
    // Våben gør ondt: kraft fra udstyret, og et nærkampsmonster uden våben slår svagere.
    const unarmed = isMeleeMonster(monster.def) && !monster.gear.mainHand;
    const power = (1 + monster.stats.power / 100) * (unarmed ? UNARMED_DAMAGE_FACTOR : 1);
    const rolled = rollAmount(monster.def.damage, power, this.random);
    const amount = Math.max(1, Math.round(rolled * (1 - armorReduction(target.character.armor))));
    target.state.hp = Math.max(0, target.state.hp - amount);
    const kill = target.state.hp === 0;
    this.events.combat({ s: monster.id, t: target.id, a: "attack", v: amount, k: "damage", kill });
    if (kill) this.killPlayer(target, monster.def.name);
  }

  // --- Spillere ---

  addPlayer(id: string, init: PlayerInit, position: Position | null): PlayerEntity {
    // Står der nu noget (fx et nyt hus), hvor figuren blev gemt, starter den ved startpladsen.
    const saved = position && !this.blocked(position) ? position : null;
    const pos = saved ?? this.randomSpawnPosition();
    const body = new CharacterBody(this.physics, pos.x, pos.z, pos.rotY);
    // Lidt over den gemte højde (og aldrig under jorden, hvis terrænet er ændret).
    if (saved) body.setPosition(pos.x, Math.max(pos.y, terrainHeight(pos.x, pos.z)) + 0.05, pos.z);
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
    for (const bags of this.loot.values()) bags.delete(id);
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
    if (player.state.resource < ability.cost) return "resource";

    // Styrke (våben) eller intelligens/visdom (magi) gør evnen stærkere.
    const attribute =
      ability.scaling === "weapon"
        ? player.character.weaponPower
        : ability.scaling === "spell"
          ? player.character.spellPower
          : 1;
    // Uden våben i hånden slår man med knytnæverne og rammer svagere.
    const unarmed = isMeleeAbility(ability) && !player.state.mainHand;
    const power =
      levelPowerMultiplier(player.state.level) *
      (1 + player.stats.power / 100) *
      attribute *
      (unarmed ? UNARMED_DAMAGE_FACTOR : 1);
    const rolled = rollAmount(ability.power, power, this.random);

    if (ability.kind === "heal") {
      const s = player.state;
      const healed = Math.min(rolled, s.maxHp - s.hp);
      s.hp += healed;
      s.resource -= ability.cost;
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
    player.state.resource -= ability.cost;
    player.lastCombatAt = this.time;
    // Monstrets rustning (skjold, hjelm ...) tager noget af skaden.
    const amount = Math.max(1, Math.round(rolled * (1 - armorReduction(target.stats.armor))));
    const killed = target.takeDamage(amount, id, this.time);
    this.events.combat({ s: id, t: target.id, a: abilityId, v: amount, k: "damage", kill: killed });
    if (killed) this.rewardKill(target);
    return null;
  }

  // --- Taske og bytte ---

  /** Udfører en handling i tasken. Afviste handlinger giver spilleren en besked. */
  inventoryAction(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const problem = this.applyInventoryAction(player, payload as Partial<InventoryAction> | null);
    if (problem) this.events.notice(id, problem);
    // Klienten får altid den rigtige taske tilbage, også når noget blev afvist.
    this.events.inventory(id);
  }

  private applyInventoryAction(player: PlayerEntity, action: Partial<InventoryAction> | null): string | null {
    const inv = player.inventory;
    const text = (p: keyof typeof INVENTORY_PROBLEM_TEXT | null) => (p ? INVENTORY_PROBLEM_TEXT[p] : null);
    switch (action?.op) {
      case "equip": {
        if (!inv.validIndex(action.i)) return text("invalid");
        if (player.state.dead) return "Du er død.";
        const problem = inv.equip(action.i, player.state.level);
        if (!problem) player.applyEquipment();
        return text(problem);
      }
      case "unequip": {
        const slot = action.slot as EquipSlot;
        if (!Object.hasOwn(inv.equipment, slot)) return text("invalid");
        if (player.state.dead) return "Du er død.";
        const problem = inv.unequip(slot, inv.validIndex(action.to) ? action.to : undefined);
        if (!problem) player.applyEquipment();
        return text(problem);
      }
      case "move":
        return text(inv.move(action.from as number, action.to as number));
      case "use":
        if (!inv.validIndex(action.i)) return text("invalid");
        return this.useItem(player, action.i);
      case "destroy":
        if (!inv.validIndex(action.i) || !inv.take(action.i, Infinity)) return text("invalid");
        return null;
      default:
        return text("invalid");
    }
  }

  private useItem(player: PlayerEntity, index: number): string | null {
    const stack = player.inventory.bag[index];
    const def = stack ? ITEMS[stack.id] : undefined;
    if (!def) return INVENTORY_PROBLEM_TEXT.invalid;
    if (def.kind === "equipment") {
      const problem = player.inventory.equip(index, player.state.level);
      if (!problem) player.applyEquipment();
      return problem ? INVENTORY_PROBLEM_TEXT[problem] : null;
    }
    if (def.kind !== "consumable" || !def.heal) return "Den kan ikke bruges.";
    if (player.state.dead) return "Du er død.";
    if (this.time + COOLDOWN_TOLERANCE < player.potionReadyAt) return "Ikke klar endnu.";
    const s = player.state;
    if (s.hp >= s.maxHp) return "Du har allerede fuldt liv.";
    player.inventory.take(index, 1);
    player.potionReadyAt = this.time + POTION_COOLDOWN;
    const healed = Math.min(def.heal, s.maxHp - s.hp);
    s.hp += healed;
    this.events.combat({ s: player.id, t: player.id, a: "item", v: healed, k: "heal" });
    return null;
  }

  /** Sekunder til spilleren kan drikke igen. */
  potionCooldown(id: string): number {
    const player = this.playersById.get(id);
    return player ? Math.max(0, player.potionReadyAt - this.time) : 0;
  }

  /** Samler alt bytte op fra et lig. Det der ikke er plads til, bliver liggende. */
  takeLoot(id: string, monsterId: unknown) {
    const player = this.playersById.get(id);
    if (!player || typeof monsterId !== "string") return;
    const bag = this.loot.get(monsterId)?.get(id);
    const corpse = this.monstersById.get(monsterId);
    if (!bag || !corpse) return this.events.notice(id, "Der er intet at samle op.");
    if (player.state.dead) return this.events.notice(id, "Du er død.");
    const p = player.body.state;
    const m = corpse.body.state;
    if (Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) > LOOT_RANGE + RANGE_TOLERANCE) {
      return this.events.notice(id, "For langt væk.");
    }

    const received: Received = { gold: bag.gold, items: [] };
    player.inventory.addGold(bag.gold);
    bag.gold = 0;
    const left: ItemStack[] = [];
    for (const stack of bag.items) {
      const rest = player.inventory.add(stack.id, stack.n);
      if (rest < stack.n) received.items.push({ id: stack.id, n: stack.n - rest });
      if (rest > 0) left.push({ id: stack.id, n: rest });
    }
    bag.items = left;
    // Udstyr der er samlet op, forsvinder fra liget.
    for (const slot of EQUIP_SLOTS) {
      const id = corpse.state[slot];
      if (id && received.items.some((r) => r.id === id) && !left.some((l) => l.id === id)) corpse.state[slot] = "";
    }
    if (left.length === 0) {
      this.loot.get(monsterId)!.delete(id);
      this.events.loot(id, { m: monsterId, available: false });
    } else {
      this.events.notice(id, INVENTORY_PROBLEM_TEXT.full);
    }
    if (received.gold > 0 || received.items.length > 0) {
      this.events.received(id, received);
      this.events.inventory(id);
    }
  }

  // --- NPC'er: quests og handel ---

  /** Det spilleren har nået: niveau, afleverede quests og nøgler (bruges til alle krav). */
  private progressOf(player: PlayerEntity): Progress {
    return {
      level: player.state.level,
      questDone: (q) => player.quests.done.has(q),
      hasKey: (k) => player.inventory.hasKey(k),
    };
  }

  /** Gå gennem en port: kravene tjekkes, og spilleren flyttes (nøglen bruges ikke op). */
  useGate(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player || player.state.dead) return;
    const gateId = (payload as { gate?: unknown } | null)?.gate;
    const gate = typeof gateId === "string" && Object.hasOwn(GATES, gateId) ? GATES[gateId] : undefined;
    if (!gate) return this.events.notice(id, "Det kan du ikke.");
    if (!gateInRange(gate, player.body.state, RANGE_TOLERANCE)) return this.events.notice(id, "Du er for langt fra porten.");
    const missing = unmet(gate.requires, this.progressOf(player));
    if (missing.length > 0) {
      const why = `Kræver: ${describeRequirements(missing)}.`;
      return this.events.notice(id, gate.locked ? `${gate.locked} ${why}` : why);
    }
    player.body.setPosition(gate.toX, terrainHeight(gate.toX, gate.toZ) + 0.05, gate.toZ);
    player.body.applyState({ ...player.body.state, rotY: gate.toRotY, vy: 0 });
    player.syncFromBody();
  }

  /** NPC'en, hvis spilleren lever og står tæt nok på den; ellers en besked. */
  private npcInReach(player: PlayerEntity, npcId: unknown): NpcDef | string {
    if (!isNpcId(npcId)) return "Det kan du ikke.";
    if (player.state.dead) return "Du er død.";
    const npc = NPCS[npcId]!;
    if (!npcAvailable(npc, this.progressOf(player))) return "Det kan du ikke.";
    if (!inNpcRange(npc, player.body.state, RANGE_TOLERANCE)) return `Du er for langt fra ${npc.name}.`;
    return npc;
  }

  /** Tag imod, aflevér eller opgiv en quest. */
  questAction(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const action = payload as Partial<QuestAction> | null;
    const problem = this.applyQuestAction(player, action);
    if (problem) this.events.notice(id, problem);
    this.events.quests(id);
  }

  private applyQuestAction(player: PlayerEntity, action: Partial<QuestAction> | null): string | null {
    if (!action || !isQuestId(action.q)) return QUEST_PROBLEM_TEXT.invalid;
    const quest = QUESTS[action.q]!;
    const log = player.quests;
    if (action.op === "abandon") return log.abandon(quest.id) ? null : QUEST_PROBLEM_TEXT.invalid;
    if (action.op !== "accept" && action.op !== "turnIn") return QUEST_PROBLEM_TEXT.invalid;

    const npc = this.npcInReach(player, action.npc);
    if (typeof npc === "string") return npc;
    if (npc.id !== quest.giver) return QUEST_PROBLEM_TEXT.invalid;

    if (action.op === "accept") {
      const problem = log.accept(quest.id, player.state.level, (k) => player.inventory.hasKey(k));
      return problem ? QUEST_PROBLEM_TEXT[problem] : null;
    }

    // Aflevering: alle mål nået, og der er plads til belønningen.
    const inv = player.inventory;
    if (!log.active[quest.id]) return QUEST_PROBLEM_TEXT.invalid;
    if (!log.isComplete(quest.id, inv)) return QUEST_PROBLEM_TEXT.not_ready;
    const after = new Inventory(inv.toJSON(), player.model);
    for (const o of quest.objectives) if (o.type === "collect") after.remove(o.item, o.count);
    const items = rewardItems(quest.rewards, player.model);
    if (!after.fits(items)) return INVENTORY_PROBLEM_TEXT.full;

    for (const o of quest.objectives) if (o.type === "collect") inv.remove(o.item, o.count);
    for (const s of items) inv.add(s.id, s.n);
    inv.addGold(quest.rewards.gold);
    log.complete(quest.id);
    this.events.received(player.id, { gold: quest.rewards.gold, items });
    this.events.inventory(player.id);
    this.giveXp(player, quest.rewards.xp, quest.name);
    this.events.notice(player.id, `Quest klaret: ${quest.name}`);
    return null;
  }

  /** Køb og salg hos en handelsmand. */
  shopAction(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const problem = this.applyShopAction(player, payload as Partial<ShopAction> | null);
    if (problem) this.events.notice(id, problem);
    this.events.inventory(id);
  }

  private applyShopAction(player: PlayerEntity, action: Partial<ShopAction> | null): string | null {
    const npc = this.npcInReach(player, action?.npc);
    if (typeof npc === "string") return npc;
    if (!npc.shop) return `${npc.name} handler ikke.`;
    const progress = this.progressOf(player);
    const inv = player.inventory;

    if (action?.op === "buy") {
      const item = action.item;
      const entry = isItemId(item) ? shopEntries(npc).find((e) => e.item === item) : undefined;
      if (!entry || !isItemId(item)) return "Den har han ikke.";
      if (!meets(entry.requires, progress)) return `Kræver: ${describeRequirements(unmet(entry.requires, progress))}.`;
      const def = ITEMS[item]!;
      const n = Number.isInteger(action.n) ? Math.min(Math.max(action.n as number, 1), def.stack) : 1;
      const cost = buyPrice(def.value * n, player.character.attributes.cha);
      if (inv.gold < cost) return "Du har ikke guld nok.";
      if (!inv.fits([{ id: def.id, n }])) return INVENTORY_PROBLEM_TEXT.full;
      inv.gold -= cost;
      inv.add(def.id, n);
      return null;
    }

    if (action?.op === "sell") {
      if (!inv.validIndex(action.i)) return INVENTORY_PROBLEM_TEXT.invalid;
      const stack = inv.bag[action.i];
      if (!stack) return INVENTORY_PROBLEM_TEXT.invalid;
      const def = ITEMS[stack.id]!;
      // Det man har brug for til en aktiv quest, kan man ikke komme til at sælge.
      if (this.neededForQuest(player, stack.id)) return "Den skal du bruge til en quest.";
      const sold = inv.take(action.i, stack.n)!;
      inv.addGold(sellPrice(def.value * sold.n, player.character.attributes.cha));
      return null;
    }
    return INVENTORY_PROBLEM_TEXT.invalid;
  }

  private neededForQuest(player: PlayerEntity, item: string): boolean {
    return Object.keys(player.quests.active).some((q) =>
      QUESTS[q]!.objectives.some((o) => o.type === "collect" && o.item === item),
    );
  }

  /** Fordeler frie attributpoint. */
  spendPoints(id: string, add: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const result = spendPoints(player.spent, add, player.state.level);
    if (typeof result === "string") {
      this.events.notice(id, result === "points" ? "Du har ikke så mange point." : "Det kan du ikke.");
    } else {
      player.spent = result;
      player.applyEquipment();
    }
    this.events.attributes(id);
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
    player.state.resource = player.state.maxResource;
    player.regenPool = 0;
    player.resourcePool = 0;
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
    if (s.dead) return;
    const resting = this.time - player.lastCombatAt > OUT_OF_COMBAT_SECONDS;
    if (s.hp < s.maxHp) {
      player.regenPool += s.maxHp * (resting ? REGEN_OUT_OF_COMBAT : REGEN_IN_COMBAT) * SIM_DT;
      const whole = Math.floor(player.regenPool);
      if (whole > 0) {
        player.regenPool -= whole;
        s.hp = Math.min(s.maxHp, s.hp + whole);
      }
    }
    if (s.resource < s.maxResource) {
      // Energi kommer hurtigt igen; mana langsomt (en andel af max).
      const perSecond =
        player.character.resource === "energy"
          ? resting
            ? ENERGY_REGEN_OUT_OF_COMBAT
            : ENERGY_REGEN_IN_COMBAT
          : s.maxResource * (resting ? MANA_REGEN_OUT_OF_COMBAT : MANA_REGEN_IN_COMBAT);
      player.resourcePool += perSecond * SIM_DT;
      const whole = Math.floor(player.resourcePool);
      if (whole > 0) {
        player.resourcePool -= whole;
        s.resource = Math.min(s.maxResource, s.resource + whole);
      }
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

  /**
   * Alle der har gjort skade på monstret får deres del. En spiller alene får
   * fuld erfaring og eget bytte. I en gruppe deles erfaring og guld mellem de
   * medlemmer, der er i nærheden (se rewardGroup), og udstyr rulles der om.
   * Det monstret bar, findes kun én gang og går til den, der (eller hvis gruppe)
   * gjorde mest skade.
   */
  private rewardKill(monster: MonsterEntity) {
    // Enheder: en spiller alene eller en hel gruppe, med samlet skade.
    const units: Array<{ members: PlayerEntity[]; threat: number }> = [];
    const placed = new Set<string>();
    for (const playerId of monster.threat.keys()) {
      const player = this.playersById.get(playerId);
      if (!player || placed.has(playerId)) continue;
      const members = this.shareMembers(monster, player);
      for (const m of members) placed.add(m.id);
      const threat = members.reduce((sum, m) => sum + (monster.threat.get(m.id) ?? 0), 0);
      units.push({ members, threat });
    }
    let gearUnit: (typeof units)[number] | undefined;
    for (const unit of units) if (!gearUnit || unit.threat > gearUnit.threat) gearUnit = unit;

    for (const unit of units) {
      const withGear = unit === gearUnit;
      // Drabet tæller for alle, der deler det, hvis de har questen (onKill rører kun aktive quests).
      for (const m of unit.members) {
        if (m.quests.onKill(monster.def.kind).length > 0) this.events.quests(m.id);
      }
      if (unit.members.length === 1) {
        const player = unit.members[0]!;
        this.giveXp(player, xpForKill(monster.def.xp, monster.def.level, player.state.level), monster.def.name);
        this.dropLoot(monster, player, withGear);
      } else {
        this.rewardGroup(monster, unit.members, withGear);
      }
    }
  }

  /**
   * De der deler et drab med `player`: gruppens medlemmer, som enten har været
   * med i kampen eller lever og står inden for GROUP_SHARE_RANGE af monstret.
   * Er der under to, er spilleren alene.
   */
  private shareMembers(monster: MonsterEntity, player: PlayerEntity): PlayerEntity[] {
    const ids = this.groups.membersOf(player.id);
    if (ids.length < 2) return [player];
    const at = monster.body.state;
    const members = ids.flatMap((id) => {
      const p = this.playersById.get(id);
      if (!p) return [];
      const near = !p.state.dead && Math.hypot(p.body.state.x - at.x, p.body.state.z - at.z) <= GROUP_SHARE_RANGE;
      return monster.threat.has(id) || near ? [p] : [];
    });
    return members.length >= 2 ? members : [player];
  }

  /** Erfaring, guld og bytte for en gruppe der slog et monster ihjel sammen. */
  private rewardGroup(monster: MonsterEntity, members: PlayerEntity[], withGear: boolean) {
    const def = monster.def;
    const ids = members.map((m) => m.id);
    const xp = groupKillXp(def.xp, def.level, members.map((m) => m.state.level));
    if (xp > 0) {
      for (const m of members) this.giveXp(m, xp, def.name, members.length);
    } else {
      this.events.chat(ids, `${def.name} er for let for gruppen: ingen får erfaring.`);
    }

    // Guld rulles én gang og deles. Personligt bytte (drikke, skrammel, nøgler) rulles pr. medlem.
    const gold = splitEvenly(rollGold(def.kind, this.random), members.length);
    const rolls = new Map<string, LootBag>();
    const drops: Array<{ stack: ItemStack; candidates: PlayerEntity[] }> = [];
    members.forEach((m, i) => {
      const own = rollLoot(def.kind, m.model, this.random, this.progressOf(m));
      const bag: LootBag = { gold: gold[i]!, items: [] };
      for (const stack of own.items) {
        if (!isRollable(stack.id)) {
          bag.items.push(stack);
          continue;
        }
        const candidates = members.filter((o) => canLoot(def.kind, stack.id, o.model, this.progressOf(o)));
        drops.push({ stack, candidates: candidates.length > 0 ? candidates : [m] });
      }
      rolls.set(m.id, bag);
    });
    if (withGear) {
      for (const slot of EQUIP_SLOTS) {
        const id = monster.gear[slot];
        if (!id) continue;
        const usable = members.filter((m) => !ITEMS[id]?.classes || ITEMS[id]!.classes!.includes(m.model));
        drops.push({ stack: { id, n: 1 }, candidates: usable.length > 0 ? usable : members });
      }
    }

    // Udstyr af kvalitet rulles der om: 1–100, højeste vinder.
    for (const { stack, candidates } of drops) {
      const name = ITEMS[stack.id]?.name ?? stack.id;
      if (candidates.length === 1) {
        rolls.get(candidates[0]!.id)!.items.unshift(stack);
        this.events.chat(ids, `${candidates[0]!.state.name} får ${name}.`);
        continue;
      }
      const { winner, rolls: thrown } = rollOff(candidates, this.random);
      rolls.get(winner.id)!.items.unshift(stack);
      const list = thrown.map((t) => `${t.who.state.name} ${t.roll}`).join(", ");
      this.events.chat(ids, `Rul om ${name}: ${list}. ${winner.state.name} vinder.`);
    }

    let bags = this.loot.get(monster.id);
    for (const m of members) {
      const bag = rolls.get(m.id)!;
      if (bag.gold === 0 && bag.items.length === 0) continue;
      if (!bags) this.loot.set(monster.id, (bags = new Map()));
      bags.set(m.id, bag);
      this.events.loot(m.id, { m: monster.id, available: true });
    }
  }

  /** Giver erfaring (og evt. nye niveauer). */
  private giveXp(player: PlayerEntity, gained: number, from: string, group?: number) {
    const s = player.state;
    const result = addXp(s.level, s.xp, gained);
    s.xp = result.xp;
    const event: XpEvent = { gained, from };
    if (group) event.group = group;
    if (result.levelsGained > 0) {
      s.level = result.level;
      player.applyEquipment();
      s.hp = s.maxHp;
      s.resource = s.maxResource;
      event.levelUp = result.level;
      this.events.announce(`${s.name} er nu niveau ${result.level}!`);
    }
    this.events.xp(player.id, event);
  }

  private dropLoot(monster: MonsterEntity, player: PlayerEntity, getsGear: boolean) {
    const roll = rollLoot(monster.def.kind, player.model, this.random, this.progressOf(player));
    if (getsGear) {
      for (const slot of EQUIP_SLOTS) {
        const id = monster.gear[slot];
        if (id) roll.items.unshift({ id, n: 1 });
      }
    }
    if (roll.gold === 0 && roll.items.length === 0) return;
    let bags = this.loot.get(monster.id);
    if (!bags) this.loot.set(monster.id, (bags = new Map()));
    bags.set(player.id, roll);
    this.events.loot(player.id, { m: monster.id, available: true });
  }

  private updateSpawns() {
    for (const slot of this.slots) {
      const m = slot.monster;
      if (m && !m.alive) {
        // Liget bliver liggende for sig selv; pladsen venter på et nyt monster.
        this.corpses.add(m);
        slot.monster = null;
        slot.respawnAt = m.diedAt + (m.def.respawn ?? MONSTER_RESPAWN_SECONDS);
      } else if (!m && this.time >= slot.respawnAt) {
        this.spawnMonster(slot);
      }
    }
    for (const corpse of this.corpses) {
      const hasLoot = (this.loot.get(corpse.id)?.size ?? 0) > 0;
      const lifetime = hasLoot ? MONSTER_LOOT_CORPSE_SECONDS : MONSTER_CORPSE_SECONDS;
      if (this.time - corpse.diedAt >= lifetime) {
        this.corpses.delete(corpse);
        this.loot.delete(corpse.id);
        this.removeMonster(corpse);
      }
    }
  }

  private spawnMonster(slot: SpawnSlot) {
    const { point } = slot;
    const id = `${MONSTER_ID_PREFIX}${this.nextMonsterId++}`;
    const body = new CharacterBody(this.physics, point.x, point.z, point.rotY);
    const monster = new MonsterEntity(id, point, body, this.time, rollMonsterGear(point.kind, this.random));
    slot.monster = monster;
    this.monstersById.set(id, monster);
    this.state.monsters.set(id, monster.state);
  }

  private removeMonster(monster: MonsterEntity) {
    this.monstersById.delete(monster.id);
    this.state.monsters.delete(monster.id);
    monster.body.dispose();
  }

  private blocked(p: Position): boolean {
    const y = Math.max(p.y, terrainHeight(p.x, p.z));
    return this.physics.overlapsStatic({ x: p.x, y, z: p.z }, CHARACTER.radius, CHARACTER.halfHeight);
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

import { Room, ServerError, type AuthContext, type Client } from "@colyseus/core";
import {
  CHAT_MIN_INTERVAL_MS,
  LeaveCode,
  MAX_PLAYERS_PER_ZONE,
  MAX_LEVEL,
  Msg,
  SERVER_PATCH_RATE,
  SIM_DT,
  WORLD_SIZE,
  ZonePhysics,
  ZoneState,
  loadRapier,
  sanitizeChat,
  type AbilityRejected,
  type ChatMessage,
  type CombatEvent,
  type InventorySnapshot,
  type LootAvailable,
  type Notice,
  type Received,
  type UseAbility,
  type XpEvent,
  sanitizeInventory,
  sanitizeQuestLog,
  type QuestLogData,
  sanitizeAttributes,
  type AttributeSnapshot,
} from "@onlinerpg/shared";
import type { CharacterPosition, CharacterProgress } from "../data/store";
import type { PlayerEntity } from "../game/PlayerEntity";
import { ZoneWorld, type Position } from "../game/ZoneWorld";
import { getServices } from "../services";
import type { CharacterClaim } from "./OnlineCharacters";

interface AuthData {
  accountId: number;
  characterId: number;
}

/** Hvor ofte alle spilleres position gemmes, ud over når de logger ud. */
const SAVE_INTERVAL_MS = 60_000;
/** En gemt position uden for dette område (fx efter ændret kort) ignoreres. */
const MAX_SAVED_COORD = WORLD_SIZE / 2 - 5;

interface ClientSession {
  characterId: number;
  claim: CharacterClaim;
  player: PlayerEntity;
  lastChatAt: number;
}

/**
 * Én zone i den delte verden. Selve simuleringen (bevægelse, monstre, kamp)
 * ligger i {@link ZoneWorld}; rummet står for forbindelser, beskeder,
 * login og at gemme figurerne.
 */
export class ZoneRoom extends Room<{ state: ZoneState }> {
  override maxClients = MAX_PLAYERS_PER_ZONE;
  /** Klienten sender ca. 20 input-pakker/s plus evner og lidt chat. */
  override maxMessagesPerSecond = 80;

  private world!: ZoneWorld;
  private readonly sessions = new Map<string, ClientSession>();

  override async onCreate(options: { zoneId?: string }) {
    const physics = new ZonePhysics(await loadRapier());
    this.setState(new ZoneState({ zoneId: options.zoneId ?? "start" }));
    this.world = new ZoneWorld(physics, this.state, {
      combat: (event: CombatEvent) => this.broadcast(Msg.Combat, event),
      xp: (playerId: string, event: XpEvent) => this.clients.getById(playerId)?.send(Msg.Xp, event),
      announce: (text: string) => this.broadcast(Msg.Chat, { from: null, text } satisfies ChatMessage),
      inventory: (playerId: string) => this.sendInventory(playerId),
      loot: (playerId: string, event: LootAvailable) => this.clients.getById(playerId)?.send(Msg.Loot, event),
      received: (playerId: string, event: Received) => this.clients.getById(playerId)?.send(Msg.Received, event),
      notice: (playerId: string, text: string) =>
        this.clients.getById(playerId)?.send(Msg.Notice, { text } satisfies Notice),
      quests: (playerId: string) => this.sendQuests(playerId),
      attributes: (playerId: string) => this.sendAttributes(playerId),
    });
    this.patchRate = 1000 / SERVER_PATCH_RATE;

    this.onMessage(Msg.Input, (client, packet: unknown) => this.world.receiveInput(client.sessionId, packet));
    this.onMessage(Msg.Chat, (client, payload: unknown) => this.receiveChat(client, payload));
    this.onMessage(Msg.Ability, (client, payload: unknown) => this.receiveAbility(client, payload));
    this.onMessage(Msg.Respawn, (client) => this.world.respawn(client.sessionId));
    this.onMessage(Msg.InventoryAction, (client, payload: unknown) =>
      this.world.inventoryAction(client.sessionId, payload),
    );
    this.onMessage(Msg.QuestAction, (client, payload: unknown) => this.world.questAction(client.sessionId, payload));
    this.onMessage(Msg.UseGate, (client, payload: unknown) => this.world.useGate(client.sessionId, payload));
    this.onMessage(Msg.Shop, (client, payload: unknown) => this.world.shopAction(client.sessionId, payload));
    this.onMessage(Msg.SpendPoints, (client, payload: unknown) =>
      this.world.spendPoints(client.sessionId, (payload as { add?: unknown } | null)?.add),
    );
    this.onMessage(Msg.TakeLoot, (client, payload: unknown) =>
      this.world.takeLoot(client.sessionId, (payload as { m?: unknown } | null)?.m),
    );

    this.setFixedTimestep(() => this.world.tick(), Math.round(1 / SIM_DT));
    this.clock.setInterval(() => void this.saveAll(), SAVE_INTERVAL_MS);
  }

  /** Tjekker sessionstokenet og at figuren tilhører kontoen. */
  override async onAuth(_client: Client, options: unknown, context: AuthContext): Promise<AuthData> {
    const { accounts } = getServices();
    const session = await accounts.authenticate(context.token);
    if (!session) throw new ServerError(401, "Du er ikke logget ind.");
    const characterId = Number((options as { characterId?: unknown } | null)?.characterId);
    const character = Number.isInteger(characterId)
      ? await accounts.store.getCharacter(session.accountId, characterId)
      : null;
    if (!character) throw new ServerError(404, "Figuren findes ikke.");
    return { accountId: session.accountId, characterId };
  }

  override async onJoin(client: Client, _options: unknown, auth: AuthData) {
    const { accounts, online } = getServices();
    // Er figuren allerede i spillet, smides den gamle forbindelse ud, og vi
    // venter, til den har gemt, så vi indlæser den nyeste tilstand.
    const claim = await online.claim(auth.characterId, () => client.leave(LeaveCode.LoggedInElsewhere));
    try {
      const character = await accounts.store.getCharacter(auth.accountId, auth.characterId);
      if (!character) throw new ServerError(404, "Figuren findes ikke.");
      const saved = character.position;
      const position = saved && isUsablePosition(saved, this.state.zoneId) ? saved : null;
      const level = Math.min(Math.max(character.level, 1), MAX_LEVEL);
      const player = this.world.addPlayer(
        client.sessionId,
        {
          name: character.name,
          model: character.model,
          level,
          xp: Math.max(character.xp, 0),
          inventory: sanitizeInventory(character.inventory, character.model),
          quests: sanitizeQuestLog(character.quests),
          attributes: sanitizeAttributes(character.attributes, level),
        },
        position,
      );
      this.sessions.set(client.sessionId, { characterId: character.id, claim, player, lastChatAt: 0 });
      this.sendInventory(client.sessionId);
      this.sendQuests(client.sessionId);
      this.sendAttributes(client.sessionId);
      this.broadcast(Msg.Chat, { from: null, text: `${character.name} er ankommet.` } satisfies ChatMessage, {
        except: client,
      });
      console.log(`[zone:${this.state.zoneId}] ${character.name} kom ind (${this.clients.length} online)`);
    } catch (err) {
      claim.release();
      throw err;
    }
  }

  override async onLeave(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    // Fjernes først, så et dobbeltkald ikke gemmer og frigiver to gange.
    this.sessions.delete(client.sessionId);
    const progress = this.progressOf(session);
    this.world.removePlayer(client.sessionId);
    const name = session.player.state.name;
    this.broadcast(Msg.Chat, { from: null, text: `${name} er rejst.` } satisfies ChatMessage);
    console.log(`[zone:${this.state.zoneId}] ${name} forlod zonen`);
    try {
      await this.save([progress]);
    } finally {
      session.claim.release();
    }
  }

  override async onDispose() {
    // Normalt er alle allerede gemt i onLeave; dette er et sikkerhedsnet.
    const remaining = [...this.sessions.values()];
    this.sessions.clear();
    try {
      await this.save(remaining.map((s) => this.progressOf(s)));
    } finally {
      for (const s of remaining) s.claim.release();
      this.world?.dispose();
      this.world?.physics.dispose();
    }
  }

  private receiveChat(client: Client, payload: unknown) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    const now = Date.now();
    if (now - session.lastChatAt < CHAT_MIN_INTERVAL_MS) return;
    const text = sanitizeChat((payload as { text?: unknown } | null)?.text);
    if (!text) return;
    session.lastChatAt = now;
    this.broadcast(Msg.Chat, { from: session.player.state.name, text } satisfies ChatMessage);
  }

  private receiveAbility(client: Client, payload: unknown) {
    const msg = payload as Partial<UseAbility> | null;
    const reason = this.world.useAbility(client.sessionId, msg?.a, msg?.t);
    if (reason) client.send(Msg.AbilityRejected, { a: String(msg?.a ?? ""), reason } satisfies AbilityRejected);
  }

  private sendInventory(playerId: string) {
    const session = this.sessions.get(playerId);
    if (!session) return;
    const snapshot: InventorySnapshot = {
      ...session.player.inventory.toJSON(),
      potionCooldown: this.world.potionCooldown(playerId),
    };
    this.clients.getById(playerId)?.send(Msg.Inventory, snapshot);
  }

  private sendQuests(playerId: string) {
    const session = this.sessions.get(playerId);
    if (!session) return;
    this.clients.getById(playerId)?.send(Msg.Quests, session.player.quests.toJSON() satisfies QuestLogData);
  }

  private sendAttributes(playerId: string) {
    const session = this.sessions.get(playerId);
    if (!session) return;
    const snapshot: AttributeSnapshot = { spent: { ...session.player.spent } };
    this.clients.getById(playerId)?.send(Msg.Attributes, snapshot);
  }

  private progressOf(session: ClientSession): CharacterProgress {
    const { player } = session;
    const pos: Position = this.world.savePosition(player);
    return {
      id: session.characterId,
      position: { zone: this.state.zoneId, ...pos },
      level: player.state.level,
      xp: player.state.xp,
      inventory: player.inventory.toJSON(),
      quests: player.quests.toJSON(),
      attributes: { ...player.spent },
    };
  }

  private async saveAll() {
    await this.save([...this.sessions.values()].map((s) => this.progressOf(s)));
  }

  private async save(updates: CharacterProgress[]) {
    if (updates.length === 0) return;
    try {
      await getServices().accounts.store.saveCharacters(updates);
    } catch (err) {
      console.error(`[zone:${this.state.zoneId}] Kunne ikke gemme ${updates.length} figur(er):`, err);
    }
  }
}

function isUsablePosition(p: CharacterPosition, zone: string): boolean {
  const finite = [p.x, p.y, p.z, p.rotY].every(Number.isFinite);
  return (
    finite && p.zone === zone && Math.abs(p.x) <= MAX_SAVED_COORD && Math.abs(p.z) <= MAX_SAVED_COORD && p.y > -20
  );
}

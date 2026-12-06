import { Room, ServerError, type AuthContext, type Client } from "@colyseus/core";
import {
  CHAT_MIN_INTERVAL_MS,
  CharacterBody,
  EMPTY_INPUT,
  MAX_PLAYERS_PER_ZONE,
  Msg,
  PlayerState,
  SERVER_PATCH_RATE,
  SIM_DT,
  ZonePhysics,
  WORLD_SIZE,
  ZoneState,
  decodeInputPacket,
  LeaveCode,
  loadRapier,
  sanitizeChat,
  type ChatMessage,
  type SequencedInput,
} from "@onlinerpg/shared";
import type { CharacterPosition } from "../data/store";
import { getServices } from "../services";
import type { CharacterClaim } from "./OnlineCharacters";

interface AuthData {
  accountId: number;
  characterId: number;
}

/** Radius omkring spawnpunktet hvor nye spillere placeres. */
const SPAWN_RADIUS = 6;
/** Hvor ofte alle spilleres position gemmes, ud over når de logger ud. */
const SAVE_INTERVAL_MS = 60_000;
/** En gemt position uden for dette område (fx efter ændret kort) ignoreres. */
const MAX_SAVED_COORD = WORLD_SIZE / 2 - 5;

/**
 * Hvor mange simuleringstrin en spiller må "spare op". Giver plads til
 * netværksjitter, men forhindrer at en klient bevæger sig hurtigere end
 * realtid ved at sende ekstra input (speedhack).
 */
const MAX_STEP_CREDIT = 8;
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

interface PlayerSession {
  characterId: number;
  claim: CharacterClaim;
  state: PlayerState;
  body: CharacterBody;
  queue: SequencedInput[];
  lastReceivedSeq: number;
  credit: number;
  ticksWithoutInput: number;
  lastChatAt: number;
}

/**
 * Én zone i den delte verden. Serveren er autoritativ: klienter sender
 * input, serveren simulerer bevægelsen med samme kode som klienterne
 * forudsiger med, og resultatet synkroniseres via Colyseus' state.
 */
export class ZoneRoom extends Room<{ state: ZoneState }> {
  override maxClients = MAX_PLAYERS_PER_ZONE;
  /** Klienten sender ca. 20 input-pakker/s plus lidt chat. */
  override maxMessagesPerSecond = 60;

  private physics!: ZonePhysics;
  private readonly sessions = new Map<string, PlayerSession>();

  override async onCreate(options: { zoneId?: string }) {
    this.physics = new ZonePhysics(await loadRapier());
    this.setState(new ZoneState({ zoneId: options.zoneId ?? "start" }));
    this.patchRate = 1000 / SERVER_PATCH_RATE;

    this.onMessage(Msg.Input, (client, packet: unknown) => this.receiveInput(client, packet));
    this.onMessage(Msg.Chat, (client, payload: unknown) => this.receiveChat(client, payload));

    this.setFixedTimestep(() => this.tick(), Math.round(1 / SIM_DT));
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
    // venter, til den har gemt, så vi indlæser den nyeste position.
    const claim = await online.claim(auth.characterId, () => client.leave(LeaveCode.LoggedInElsewhere));
    try {
      const character = await accounts.store.getCharacter(auth.accountId, auth.characterId);
      if (!character) throw new ServerError(404, "Figuren findes ikke.");

      const body = this.spawnBody(character.position);
      const state = new PlayerState();
      state.name = character.name;
      state.model = character.model;
      state.ack = 0;
      copyBodyToState(body, state);
      this.state.players.set(client.sessionId, state);
      this.sessions.set(client.sessionId, {
        characterId: character.id,
        claim,
        state,
        body,
        queue: [],
        lastReceivedSeq: 0,
        credit: MAX_STEP_CREDIT,
        ticksWithoutInput: 0,
        lastChatAt: 0,
      });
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
    this.state.players.delete(client.sessionId);
    this.broadcast(Msg.Chat, { from: null, text: `${session.state.name} er rejst.` } satisfies ChatMessage);
    console.log(`[zone:${this.state.zoneId}] ${session.state.name} forlod zonen`);
    try {
      await this.save([session]);
    } finally {
      session.body.dispose();
      session.claim.release();
    }
  }

  override async onDispose() {
    // Normalt er alle allerede gemt i onLeave; dette er et sikkerhedsnet.
    const remaining = [...this.sessions.values()];
    this.sessions.clear();
    try {
      await this.save(remaining);
    } finally {
      for (const s of remaining) s.claim.release();
      this.physics?.dispose();
    }
  }

  /** Placerer en figur ved dens gemte position, eller tilfældigt ved spawn. */
  private spawnBody(saved: CharacterPosition | null): CharacterBody {
    if (saved && isUsablePosition(saved, this.state.zoneId)) {
      const body = new CharacterBody(this.physics, saved.x, saved.z, saved.rotY);
      // Lidt over den gemte højde, så figuren ikke starter inde i jorden.
      body.setPosition(saved.x, saved.y + 0.05, saved.z);
      return body;
    }
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * SPAWN_RADIUS;
    return new CharacterBody(this.physics, Math.cos(angle) * r, Math.sin(angle) * r, Math.random() * Math.PI * 2);
  }

  private async saveAll() {
    await this.save([...this.sessions.values()]);
  }

  private async save(sessions: PlayerSession[]) {
    if (sessions.length === 0) return;
    const zone = this.state.zoneId;
    const updates = sessions.map((s) => {
      const { x, y, z, rotY } = s.body.state;
      return { id: s.characterId, position: { zone, x, y, z, rotY } };
    });
    try {
      await getServices().accounts.store.saveCharacterPositions(updates);
    } catch (err) {
      console.error(`[zone:${zone}] Kunne ikke gemme ${updates.length} figur(er):`, err);
    }
  }

  private receiveInput(client: Client, packet: unknown) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    const inputs = decodeInputPacket(packet, session.lastReceivedSeq);
    if (inputs.length === 0) return;
    session.lastReceivedSeq = inputs[inputs.length - 1]!.seq;
    session.queue.push(...inputs);
    if (session.queue.length > MAX_QUEUED_INPUTS) {
      session.queue.splice(0, session.queue.length - MAX_QUEUED_INPUTS);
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
    this.broadcast(Msg.Chat, { from: session.state.name, text } satisfies ChatMessage);
  }

  /** Ét fast simuleringstrin (60 Hz) for alle spillere. */
  private tick() {
    for (const session of this.sessions.values()) {
      session.credit = Math.min(session.credit + 1, MAX_STEP_CREDIT);
      let steps = 0;
      while (session.queue.length > 0 && session.credit >= 1 && steps < MAX_STEPS_PER_TICK) {
        const input = session.queue.shift()!;
        session.body.step(input);
        session.state.ack = input.seq;
        session.credit -= 1;
        steps++;
      }

      if (steps > 0) {
        session.ticksWithoutInput = 0;
      } else if (++session.ticksWithoutInput > STARVATION_TICKS && !session.body.state.grounded) {
        // Klienten sender ikke input (fx skjult fane): lad tyngdekraften virke.
        session.body.step({ ...EMPTY_INPUT, yaw: session.body.state.rotY });
      }

      if (steps > 0 || session.ticksWithoutInput > STARVATION_TICKS) copyBodyToState(session.body, session.state);
    }
  }
}

function copyBodyToState(body: CharacterBody, state: PlayerState) {
  const s = body.state;
  state.x = s.x;
  state.y = s.y;
  state.z = s.z;
  state.rotY = s.rotY;
  state.vy = s.vy;
  state.grounded = s.grounded;
  state.locomotion = s.locomotion;
}

function isUsablePosition(p: CharacterPosition, zone: string): boolean {
  const finite = [p.x, p.y, p.z, p.rotY].every(Number.isFinite);
  return (
    finite && p.zone === zone && Math.abs(p.x) <= MAX_SAVED_COORD && Math.abs(p.z) <= MAX_SAVED_COORD && p.y > -20
  );
}

import { Room, type Client } from "@colyseus/core";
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
  ZoneState,
  decodeInputPacket,
  isCharacterModel,
  loadRapier,
  normalizePlayerName,
  sanitizeChat,
  type CharacterModel,
  type ChatMessage,
  type SequencedInput,
} from "@onlinerpg/shared";

export interface JoinOptions {
  name?: string;
  model?: string;
}

interface AuthData {
  name: string;
  model: CharacterModel;
}

/** Radius omkring spawnpunktet hvor nye spillere placeres. */
const SPAWN_RADIUS = 6;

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
  }

  override onAuth(_client: Client, options: JoinOptions) {
    const name = normalizePlayerName(options?.name);
    if (!name) throw new Error("Ugyldigt navn");
    const model = isCharacterModel(options?.model) ? options.model : "knight";
    return { name, model } satisfies AuthData;
  }

  override onJoin(client: Client, _options: JoinOptions, auth: AuthData) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * SPAWN_RADIUS;
    const body = new CharacterBody(this.physics, Math.cos(angle) * r, Math.sin(angle) * r, Math.random() * Math.PI * 2);
    const state = new PlayerState();
    state.name = auth.name;
    state.model = auth.model;
    state.ack = 0;
    copyBodyToState(body, state);
    this.state.players.set(client.sessionId, state);
    this.sessions.set(client.sessionId, {
      state,
      body,
      queue: [],
      lastReceivedSeq: 0,
      credit: MAX_STEP_CREDIT,
      ticksWithoutInput: 0,
      lastChatAt: 0,
    });
    this.broadcast(Msg.Chat, { from: null, text: `${auth.name} er ankommet.` } satisfies ChatMessage, { except: client });
    console.log(`[zone:${this.state.zoneId}] ${auth.name} kom ind (${this.clients.length} online)`);
  }

  override onLeave(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    session.body.dispose();
    this.sessions.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.broadcast(Msg.Chat, { from: null, text: `${session.state.name} er rejst.` } satisfies ChatMessage);
    console.log(`[zone:${this.state.zoneId}] ${session.state.name} forlod zonen`);
  }

  override onDispose() {
    this.physics?.dispose();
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

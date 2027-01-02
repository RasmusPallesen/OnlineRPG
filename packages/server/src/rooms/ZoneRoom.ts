import { Groups, INVITE_SECONDS } from "../game/groups";
import { Trades } from "../game/trade";
import { Room, ServerError, type AuthContext, type Client } from "@colyseus/core";
import { Encoder } from "@colyseus/schema";
import {
  BOTS_HELP,
  CHAT_HELP,
  type TargetMessage,
  type TradeAction,
  type BankSnapshot,
  WEATHER_IDS,
  WEATHER_LOOK,
  clockText,
  dateText,
  moonPhase,
  dayName,
  seasonOf,
  solarPhase,
  sunTimes,
  CHAT_MIN_INTERVAL_MS,
  type GroupInvite,
  type GroupSnapshot,
  parseChat,
  LeaveCode,
  MAX_PLAYERS_PER_ZONE,
  MAX_LEVEL,
  MONSTERS,
  type ActiveEvent,
  Msg,
  SERVER_PATCH_RATE,
  SIM_DT,
  ZONES,
  ZONE_IDS,
  ZonePhysics,
  NEW_CHARACTER_ZONE,
  isZoneId,
  type ZoneId,
  type ZoneJoinOptions,
  ZoneState,
  loadRapier,
  sanitizeChat,
  type AbilityRejected,
  type ChatMessage,
  type ChatCommand,
  type ChatTopic,
  type CastEvent,
  type HeavyEvent,
  type TacticEvent,
  type SpellEvent,
  sanitizeSpec,
  sanitizeBar,
  type CombatEvent,
  type InventorySnapshot,
  type LootAvailable,
  type Notice,
  type Received,
  type UseAbility,
  type AutoAttack,
  type XpEvent,
  refitArmor,
  sanitizeInventory,
  withoutConjured,
  sanitizeQuestLog,
  type QuestLogData,
  sanitizeAttributes,
  clientContent,
  sanitizeHouseData,
  respawnPoint,
  type HomeMessage,
  sanitizeStandings,
  sanitizeSkills,
  type FactionSnapshot,
  type HouseSnapshot,
  type AttributeSnapshot,
  type GmCommand,
  CRAFTS,
  type WorkEvent,
  type WorkSnapshot,
  type LineRanks,
  type LineTrial,
} from "@onlinerpg/shared";
import type { CharacterPosition, CharacterProgress } from "../data/store";
import type { PlayerEntity } from "../game/PlayerEntity";
import type { SaveUnit } from "../game/BankService";
import { ZoneWorld, type Position } from "../game/ZoneWorld";
import { getServices } from "../services";
import { BOT_ZONE } from "../bots/world";
import { isGmAdmin } from "../game/GameMaster";
import { onGmApplied, onGmEventEnded, onGmUndone, registerPlayerProbe } from "../game/gmBus";
import type { CharacterClaim } from "./OnlineCharacters";

/**
 * Bufferen, hele zonens tilstand pakkes i, når en spiller kommer ind. Standarden er 16 KB, men Dalen
 * fylder ca. 85 KB om natten med alle sine dyr (6.156) plus ca. 250 byte pr. spiller, dvs. ca. 135 KB med fuldt hus. Er den for
 * lille, udvider Colyseus den selv, men pakker alt en gang til og skriver "buffer overflow" i loggen.
 * Skal sættes, før rummene får deres tilstand. Testen stateBuffer.test.ts holder øje med pladsen.
 */
Encoder.BUFFER_SIZE = 256 * 1024;

interface AuthData {
  accountId: number;
  username: string;
  characterId: number;
}

/** Hvor ofte alle spilleres position gemmes, ud over når de logger ud. */
const SAVE_INTERVAL_MS = 60_000;
/** Administratorer, der har slået usynlighed til; gælder på tværs af zoner (rummene deler proces), indtil de slår den fra eller serveren genstartes. */
const invisibleAdmins = new Set<string>();
/** En gemt position uden for zonens område (fx efter ændret kort) ignoreres: marginen til kanten. */
const SAVED_COORD_MARGIN = 5;
/** Hvor længe klienten får til selv at forlade rummet efter en zoneovergang, før serveren gør det. */
const TRANSFER_GRACE_MS = 3000;
/** Så langt væk (m) hører man bottene snakke. */
const BOT_VOICE = 40;
/** Følger en administrator en bot (/bots følg), flyttes han hen til den, når den er kommet så langt væk (m). */
const FOLLOW_BOT_DISTANCE = 25;
const FOLLOW_BOT_MS = 2000;

interface ClientSession {
  accountId: number;
  characterId: number;
  /** Kontoens brugernavn (til administratorkommandoer). */
  username: string;
  claim: CharacterClaim;
  player: PlayerEntity;
  lastChatAt: number;
  /** Den sidste, der skrev privat til spilleren (til /r). */
  lastTellFrom: string | null;
  /** Figuren er på vej til en anden zone og gemmes dér (position i målzonen). */
  transfer: { zone: ZoneId; pos: Position } | null;
  /** Sat, mens forbindelsen er tabt og klienten har lov at komme tilbage. */
  dropped: { reject: Function } | null;
}

/**
 * Én zone i den delte verden. Selve simuleringen (bevægelse, monstre, kamp)
 * ligger i {@link ZoneWorld}; rummet står for forbindelser, beskeder,
 * login og at gemme figurerne.
 */
/** Hvor længe en tabt forbindelse kan genoprettes, før figuren fjernes. */
const RECONNECT_GRACE_S = 30;

export class ZoneRoom extends Room<{ state: ZoneState }> {
  override maxClients = MAX_PLAYERS_PER_ZONE;
  /** Klienten sender ca. 20 input-pakker/s plus evner og lidt chat. */
  override maxMessagesPerSecond = 80;

  private world!: ZoneWorld;
  private readonly sessions = new Map<string, ClientSession>();
  private readonly groups = new Groups();
  /** Handel mellem spillere i zonen. */
  private readonly trades = new Trades({
    player: (id) => this.sessions.get(id)?.player,
    send: (id, snapshot) => this.clients.getById(id)?.send(Msg.Trade, snapshot),
    inventoryChanged: (id) => {
      this.sendInventory(id);
      const session = this.sessions.get(id);
      if (session) void this.save([session]);
    },
    notice: (id, text) => this.clients.getById(id)?.send(Msg.Notice, { text } satisfies Notice),
  });

  override async onCreate(options: { zoneId?: string }) {
    const zone = ZONES[isZoneId(options.zoneId) ? options.zoneId : "start"];
    const physics = new ZonePhysics(await loadRapier(), zone);
    this.setState(new ZoneState({ zoneId: zone.id }));
    this.world = new ZoneWorld(physics, this.state, {
      combat: (event: CombatEvent) => {
        this.tallyCombat(event);
        this.broadcast(Msg.Combat, event);
      },
      xp: (playerId: string, event: XpEvent) => this.clients.getById(playerId)?.send(Msg.Xp, event),
      announce: (text: string) => this.broadcast(Msg.Chat, { from: null, text } satisfies ChatMessage),
      inventory: (playerId: string) => this.sendInventory(playerId),
      loot: (playerId: string, event: LootAvailable) => this.clients.getById(playerId)?.send(Msg.Loot, event),
      received: (playerId: string, event: Received) => this.clients.getById(playerId)?.send(Msg.Received, event),
      chat: (playerIds: readonly string[], text: string, topic?: ChatTopic) => {
        for (const id of playerIds) this.clients.getById(id)?.send(Msg.Chat, { from: null, text, ...(topic ? { topic } : {}) } satisfies ChatMessage);
      },
      notice: (playerId: string, text: string) =>
        this.clients.getById(playerId)?.send(Msg.Notice, { text } satisfies Notice),
      cast: (playerId: string, event: CastEvent) => this.clients.getById(playerId)?.send(Msg.Cast, event),
      spell: (event: SpellEvent) => this.broadcast(Msg.Spell, event),
      heavy: (event: HeavyEvent) => this.broadcast(Msg.Heavy, event),
      tactic: (event: TacticEvent) => this.broadcast(Msg.Tactic, event),
      quests: (playerId: string) => this.sendQuests(playerId),
      attributes: (playerId: string) => this.sendAttributes(playerId),
      factions: (playerId: string) => this.sendFactions(playerId),
      skills: (playerId: string) => this.sendSkills(playerId),
      trial: (playerId: string, ranks: LineRanks | null) => this.clients.getById(playerId)?.send(Msg.Trial, { ranks } satisfies LineTrial),
      work: (playerId: string, work: WorkSnapshot | null) => this.clients.getById(playerId)?.send(Msg.Work, work),
      workEvent: (event: WorkEvent) => this.broadcast(Msg.WorkEvent, event),
      houses: (playerId: string) => this.sendHouses(playerId),
      home: (playerId: string) => this.sendHome(playerId),
      transfer: (playerId: string, to: ZoneId, pos: Position) => void this.transferPlayer(playerId, to, pos),
    }, undefined, undefined, this.groups);
    // Natmonstre (Stamfaderen) følger spillets døgn; uden ur er det altid nat.
    this.world.isNight = () => {
      const clock = getServices().clock;
      return !clock || dayName(solarPhase(clock.days())) === "nat";
    };
    this.world.days = () => getServices().clock?.days() ?? null;
    this.patchRate = 1000 / SERVER_PATCH_RATE;

    this.onMessage(Msg.Input, (client, packet: unknown) => this.world.receiveInput(client.sessionId, packet));
    this.onMessage(Msg.Ready, (client) => this.world.arrived(client.sessionId));
    this.onMessage(Msg.Lines, (client, payload: unknown) => {
      const session = this.sessions.get(client.sessionId);
      if (!session) return;
      const before = session.player.skills.lines;
      const text = this.world.training.request(session.player, payload);
      if (text) client.send(Msg.Notice, { text } satisfies Notice);
      if (session.player.skills.lines !== before) void this.save([session]);
    });
    this.onMessage(Msg.House, (client, payload: unknown) => {
      const text = this.world.houseAction(client.sessionId, payload);
      if (text) client.send(Msg.Notice, { text } satisfies Notice);
    });
    // Spilmesterskærmen (G): kun GM-konti får svar; andre får ingenting at vide.
    this.onMessage(Msg.GmReportRequest, (client) => {
      const session = this.sessions.get(client.sessionId);
      const gm = getServices().gm;
      if (!session || !gm || !isGmAdmin(session.username)) return;
      void gm.report().then((report) => client.send(Msg.GmReport, report));
    });
    // Handlinger fra G-skærmen (fortryd et kald, slet en note eller en bue): kun GM-konti.
    this.onMessage(Msg.GmCommand, (client, payload: unknown) => {
      const session = this.sessions.get(client.sessionId);
      const gm = getServices().gm;
      if (!session || !gm || !isGmAdmin(session.username)) return;
      const p = payload as Partial<GmCommand> | null;
      if (!p || typeof p.n !== "number" || !Number.isInteger(p.n)) return;
      const done = p.action === "undo" ? gm.undo(p.n, session.username) : p.action === "note" ? gm.deleteNote(p.n) : p.action === "arc" ? gm.deleteArc(p.n) : Promise.resolve("");
      void done.then(async (text) => {
        if (text) client.send(Msg.Notice, { text } satisfies Notice);
        client.send(Msg.GmReport, await gm.report());
      });
    });
    // Spilmesteren: nyheder til alle, nye pladser i zonen og nyt indhold til klienterne.
    this.offGm = [
      onGmApplied((ev) => {
        for (const n of ev.news) this.broadcast(Msg.Chat, { from: null, text: `📜 ${n}` } satisfies ChatMessage);
        this.world.addSpawns(ev.content.spawns);
        for (const e of ev.events ?? []) {
          if (e.routine && e.zone === this.world.zone.id) this.broadcast(Msg.Chat, { from: null, text: `📜 ${e.startNews}` } satisfies ChatMessage);
          this.startEventWave(e);
        }
        if (ev.events?.length) for (const id of this.sessions.keys()) this.sendHouses(id);
        if (ev.tweaked || ev.content.items.length + ev.content.monsters.length + ev.content.quests.length + ev.content.npcs.length + ev.content.places.length > 0) this.broadcast(Msg.Generated, clientContent());
      }),
      onGmUndone((ev) => {
        for (const id of ev.spawnIds) this.world.removeSpawns(id);
        this.broadcast(Msg.Generated, clientContent());
        for (const id of this.sessions.keys()) this.sendHouses(id);
      }),
      onGmEventEnded((e) => {
        if (!e.routine || e.zone === this.world.zone.id) this.broadcast(Msg.Chat, { from: null, text: `📜 ${e.endNews}` } satisfies ChatMessage);
        if (e.spawn) this.world.removeSpawns(e.spawn.id);
        for (const id of this.sessions.keys()) this.sendHouses(id);
      }),
      getServices().weather?.onChange((w) => this.broadcast(Msg.Weather, w)) ?? (() => {}),
      getServices().clock?.onChange((c) => this.broadcast(Msg.Clock, c)) ?? (() => {}),
      registerPlayerProbe(() => [...this.sessions.values()].filter((s) => !s.player.bot).map((s) => ({ zone: this.state.zoneId, level: s.player.state.level, x: s.player.state.x, z: s.player.state.z }))),
    ];
    // Begivenheder, der allerede kører (fx efter en genstart af serveren), får deres bølge i denne zone.
    for (const e of getServices().world?.activeEvents() ?? []) this.startEventWave(e);
    // Vagterne kommer til sidst: de retter sig efter uret, vejret og begivenhederne.
    this.world.scene = () => ({
      wet: WEATHER_LOOK[getServices().weather?.current.id ?? "clear"].rain > 0.35,
      event: getServices().world?.activeEvents().find((e) => e.zone === this.world.zone.id && e.spawn)?.id ?? null,
    });
    this.world.startGuards();
    this.world.startSparring();
    this.world.campfires.wake();
    // Verdenstilstanden ændrer sig hele tiden (tællere, styrke): alle får en ny oversigt jævnligt.
    let sentRevision = -1;
    this.clock.setInterval(() => {
      const world = getServices().world;
      if (!world || world.revision === sentRevision) return;
      sentRevision = world.revision;
      for (const id of this.sessions.keys()) this.sendHouses(id);
    }, 15_000);
    this.onMessage(Msg.Bar, (client, payload: unknown) => {
      const p = this.sessions.get(client.sessionId)?.player;
      // Under en prøve hos træneren er knapperne kun til låns.
      if (p && !p.trial) p.actionBar = sanitizeBar(payload, p.model, p.state.level, p.spec, p.lines);
    });
    this.onMessage(Msg.Chat, (client, payload: unknown) => this.receiveChat(client, payload));
    this.onMessage(Msg.Ability, (client, payload: unknown) => this.receiveAbility(client, payload));
    this.onMessage(Msg.AutoAttack, (client, payload: unknown) => {
      const reason = this.world.setAutoAttack(client.sessionId, (payload as Partial<AutoAttack> | null)?.t);
      if (reason) client.send(Msg.AbilityRejected, { a: "auto", reason } satisfies AbilityRejected);
    });
    this.onMessage(Msg.Target, (client, payload: unknown) => this.world.setTarget(client.sessionId, (payload as Partial<TargetMessage> | null)?.t));
    this.onMessage(Msg.TradeAction, (client, payload: unknown) => this.receiveTrade(client, payload));
    this.clock.setInterval(() => this.trades.tick(), 1000);
    this.onMessage(Msg.Respawn, (client) => this.world.respawn(client.sessionId));
    this.onMessage(Msg.SetHome, (client, payload: unknown) => {
      const session = this.sessions.get(client.sessionId);
      if (!session || !this.world.setHome(client.sessionId, payload)) return;
      this.sendHome(client.sessionId);
      void this.save([session]);
    });
    this.onMessage(Msg.Craft, (client, payload: unknown) => this.world.crafting.action(client.sessionId, payload));
    this.onMessage(Msg.Campfire, (client, payload: unknown) => this.world.useCampfire(client.sessionId, payload));
    this.onMessage(Msg.InventoryAction, (client, payload: unknown) =>
      this.world.inventoryAction(client.sessionId, payload),
    );
    this.onMessage(Msg.QuestAction, (client, payload: unknown) => this.world.questAction(client.sessionId, payload));
    this.onMessage(Msg.GroupReply, (client, payload: unknown) =>
      (payload as { accept?: unknown } | null)?.accept === true ? this.acceptInvite(client) : this.declineInvite(client),
    );
    this.onMessage(Msg.UseDoor, (client, payload: unknown) => this.world.useDoor(client.sessionId, payload));
    this.onMessage(Msg.UseGate, (client, payload: unknown) => this.world.useGate(client.sessionId, payload));
    this.onMessage(Msg.BossChoice, (client, payload: unknown) => this.world.chooseBossGear(client.sessionId, payload));
    this.onMessage(Msg.Shop, (client, payload: unknown) => this.world.shopAction(client.sessionId, payload));
    this.onMessage(Msg.BankAction, (client, payload: unknown) => this.receiveBank(client, payload));
    this.onMessage(Msg.SpendPoints, (client, payload: unknown) =>
      this.world.spendPoints(client.sessionId, (payload as { add?: unknown } | null)?.add),
    );
    this.onMessage(Msg.TakeLoot, (client, payload: unknown) =>
      this.world.takeLoot(client.sessionId, (payload as { m?: unknown } | null)?.m),
    );

    const { bots } = getServices();
    const measured = bots && zone.id === BOT_ZONE;
    this.setFixedTimestep(() => (measured ? bots.timed(() => this.world.tick()) : this.world.tick()), Math.round(1 / SIM_DT));
    if (bots) this.clock.setInterval(() => this.followBots(), FOLLOW_BOT_MS);
    this.clock.setInterval(() => void this.saveAll(), SAVE_INTERVAL_MS);
    // Gruppens livspoint opdateres hos medlemmerne ca. hvert sekund.
    this.clock.setInterval(() => {
      for (const id of this.sessions.keys()) {
        const snapshot = this.groupSnapshot(id);
        if (snapshot) this.clients.getById(id)?.send(Msg.Group, snapshot);
      }
    }, 1000);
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
    return { accountId: session.accountId, username: session.username, characterId };
  }

  override async onJoin(client: Client, options: Partial<ZoneJoinOptions> | null, auth: AuthData) {
    const { accounts, online } = getServices();
    // Er figuren allerede i spillet, smides den gamle forbindelse ud, og vi
    // venter, til den har gemt, så vi indlæser den nyeste tilstand.
    const claim = await online.claim(auth.characterId, () => {
      // Er den gamle forbindelse allerede tabt, er der intet at lukke: opgiv
      // genforbindelsen, så figuren gemmes med det samme.
      const old = this.sessions.get(client.sessionId);
      if (old?.dropped) old.dropped.reject();
      else client.leave(LeaveCode.LoggedInElsewhere);
    });
    try {
      if (!(await getServices().banks.upToDate(auth.characterId))) throw new ServerError(503, "Figuren kan ikke hentes lige nu. Prøv igen om lidt.");
      const character = await accounts.store.getCharacter(auth.accountId, auth.characterId);
      if (!character) throw new ServerError(404, "Figuren findes ikke.");
      const saved = character.position;
      // Figuren står i en anden zone (fx fordi den gik ind i krypten sidst): send klienten dertil.
      const savedZone: ZoneId = !saved ? NEW_CHARACTER_ZONE : isZoneId(saved.zone) ? saved.zone : "start";
      if (savedZone !== this.state.zoneId) {
        claim.release();
        client.send(Msg.Transfer, { zone: savedZone });
        this.clock.setTimeout(() => client.leave(LeaveCode.ZoneTransfer), TRANSFER_GRACE_MS);
        return;
      }
      const position = saved && isUsablePosition(saved, this.state.zoneId) ? saved : null;
      const level = Math.min(Math.max(character.level, 1), MAX_LEVEL);
      const skills = sanitizeSkills(character.skills);
      const refit = refitArmor(sanitizeInventory(character.inventory, character.model), character.model);
      const player = this.world.addPlayer(
        client.sessionId,
        {
          name: character.name,
          model: character.model,
          appearance: character.appearance,
          level,
          xp: Math.max(character.xp, 0),
          inventory: refit.inventory,
          quests: sanitizeQuestLog(character.quests),
          attributes: sanitizeAttributes(character.attributes, level),
          spec: sanitizeSpec(character.spec, character.model, level),
          actionBar: sanitizeBar(character.actionBar, character.model, level, sanitizeSpec(character.spec, character.model, level), skills.lines),
          factions: sanitizeStandings(character.factions),
          house: sanitizeHouseData(character.house),
          skills,
          respawnPoint: respawnPoint(character.respawnPoint)?.id ?? null,
        },
        position,
      );
      this.sessions.set(client.sessionId, { accountId: auth.accountId, characterId: character.id, username: auth.username, claim, player, lastChatAt: 0, lastTellFrom: null, transfer: null, dropped: null });
      getServices().bots?.attach(character.id, { player, zone: this.state.zoneId as ZoneId, teleport: (x, z) => void this.world.teleport(client.sessionId, x, z) });
      if (options?.loading === true) this.world.arrive(client.sessionId);
      if (invisibleAdmins.has(auth.username) && isGmAdmin(auth.username)) player.state.invisible = true;
      this.sendInventory(client.sessionId);
      this.sendQuests(client.sessionId);
      this.sendAttributes(client.sessionId);
      this.sendFactions(client.sessionId);
      this.sendSkills(client.sessionId);
      this.sendHouses(client.sessionId);
      const weather = getServices().weather;
      if (weather) client.send(Msg.Weather, weather.current);
      const clock = getServices().clock;
      if (clock) client.send(Msg.Clock, clock.current);
      client.send(Msg.Bar, player.actionBar);
      this.sendHome(client.sessionId);
      if (refit.swapped.length > 0) client.send(Msg.Chat, { from: null, text: `Din klasse bærer nu andre typer rustning. Du har fået byttet til: ${refit.swapped.join(", ")}.` } satisfies ChatMessage);
      if (refit.bagged.length > 0) client.send(Msg.Chat, { from: null, text: `Din klasse kan ikke længere bære dette, så det ligger i tasken: ${refit.bagged.join(", ")}.` } satisfies ChatMessage);
      this.world.training.remind(player, false);
      this.broadcast(Msg.Chat, { from: null, text: `${character.name} er ankommet.` } satisfies ChatMessage, {
        except: client,
      });
      console.log(`[zone:${this.state.zoneId}] ${character.name} kom ind (${this.clients.length} online)`);
    } catch (err) {
      claim.release();
      throw err;
    }
  }

  /**
   * Forbindelsen røg uden at spilleren valgte det (wifi-hik, mobilnet, fanen
   * blev frosset). Figuren bliver stående, og klienten får {@link RECONNECT_GRACE_S}
   * sekunder til at genoprette forbindelsen med samme session. Først hvis det
   * ikke lykkes, kaldes onLeave, som gemmer og fjerner figuren.
   */
  override async onDrop(client: Client, code?: number) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    // Figuren står stille uden input, mens vi venter (starvation i ZoneWorld).
    const pending = this.allowReconnection(client, RECONNECT_GRACE_S);
    session.dropped = pending;
    try {
      await pending;
      session.dropped = null;
      console.log(`[zone:${this.state.zoneId}] ${session.player.state.name} fik forbindelsen igen`);
    } catch {
      console.log(`[zone:${this.state.zoneId}] ${session.player.state.name} kom ikke tilbage (kode ${code ?? "?"})`);
    }
  }

  override async onLeave(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    // Fjernes først, så et dobbeltkald ikke gemmer og frigiver to gange.
    this.sessions.delete(client.sessionId);
    getServices().bots?.detach(session.characterId, session.player);
    // Et arbejde i gang afsluttes, så det halve metal når med i tasken, der gemmes.
    this.world.crafting.leave(client.sessionId);
    const unit = this.unitOf(session);
    getServices().banks.close(session.accountId, client.sessionId);
    this.trades.playerGone(client.sessionId);
    this.world.removePlayer(client.sessionId);
    const name = session.player.state.name;
    this.leaveGroup(client.sessionId, `${name} har forladt spillet og gruppen.`);
    this.broadcast(Msg.Chat, { from: null, text: `${name} er rejst.` } satisfies ChatMessage);
    console.log(`[zone:${this.state.zoneId}] ${name} forlod zonen`);
    try {
      await getServices().banks.save([unit]);
    } finally {
      session.claim.release();
    }
  }

  private offGm: Array<() => void> = [];

  override async onDispose() {
    for (const off of this.offGm) off();
    this.offGm = [];
    // Normalt er alle allerede gemt i onLeave; dette er et sikkerhedsnet.
    const remaining = [...this.sessions.values()];
    for (const [id, s] of this.sessions) getServices().banks.close(s.accountId, id);
    this.sessions.clear();
    try {
      await this.save(remaining);
    } finally {
      for (const s of remaining) s.claim.release();
      this.world?.campfires.sleep();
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
    const name = session.player.state.name;
    const reply = (message: string) => client.send(Msg.Chat, { from: null, text: message } satisfies ChatMessage);
    const cmd = parseChat(text);

    switch (cmd.kind) {
      case "say":
        if (session.player.bot) return this.sayNearby(session.player, cmd.text);
        this.broadcast(Msg.Chat, { from: name, text: cmd.text, channel: "say" } satisfies ChatMessage);
        return;
      case "error":
        return reply(cmd.message);
      case "help":
        for (const line of CHAT_HELP) reply(line);
        if (isGmAdmin(session.username)) reply("Spilmester: /ai: bed spilmesteren om et kald · /vejr: se vejret · /vejr skyfrit|let|skyet|regn|uvejr|tåge [minutter]: skift det · /tid 22 [fast]: stil døgnet for alle (fast = det står stille) · /tid nulstil · /dato 14 marts 3 (også marts, år 3, +10 dage, fuldmåne): spring i kalenderen for alle · /gå zone: gå til en zone (til afprøvning) · /gå x z: teleportér til et koordinat i zonen (/gå alene viser, hvor du står) · /pagt [0-100|start|slut]: se eller sæt goblinernes trussel · /usynlig: skift usynlighed · /fag smedning 12 [håndelag 1-5]: sæt dit fagniveau · /materialer [antal]: fyld materialepungen");
        if (getServices().bots && isGmAdmin(session.username)) reply(BOTS_HELP);
        return;
      case "ai": {
        // Kun administratorerne (GM_ADMINS, standard "raspal") kan bede spilmesteren om et kald.
        const gm = getServices().gm;
        if (!gm || !isGmAdmin(session.username)) return reply("Ukendt kommando: /ai. Skriv /hjælp for en oversigt.");
        reply("Spilmesteren tænker …");
        void gm.run("manual", session.username).then((r) => {
          // Nyhederne er allerede sendt til alle (📜), så de gentages ikke i kvitteringen.
          for (const line of r.lines.filter((l) => !l.startsWith("Nyt: "))) client.send(Msg.Chat, { from: null, text: `[spilmester] ${line}` } satisfies ChatMessage);
        });
        return;
      }
      case "weather": {
        // Kun administratorerne: sæt vejret (eller se det nuværende).
        const weather = getServices().weather;
        if (!weather || !isGmAdmin(session.username)) return reply("Ukendt kommando: /vejr. Skriv /hjælp for en oversigt.");
        if (!cmd.id) return reply(`Vejret: ${weather.name}, ${weather.describe().temperature} grader (${weather.current.by}). Skift med /vejr ${WEATHER_IDS.join("|")} [minutter].`);
        weather.set(cmd.id, cmd.minutes, "spilmester");
        return reply(`Vejret er sat til ${weather.name} i ${cmd.minutes} min.`);
      }
      case "clock": {
        // Kun administratorerne: stil døgnet for alle (til afprøvning af nat og dag).
        const clock = getServices().clock;
        if (!clock || !isGmAdmin(session.username)) return reply("Ukendt kommando. Skriv /hjælp for en oversigt.");
        const when = () => `${dateText(clock.days())} kl. ${clockText(clock.phase())}, ${moonPhase(clock.days()).name}, ${seasonOf(clock.days())}`;
        if (cmd.action === "show") {
          const c = clock.current;
          const how = c.by === "natur" ? "naturens døgn" : c.frozen !== null ? "fastholdt af spilmesteren" : "stillet af spilmesteren";
          return reply(`Det er den ${when()} (${how}). Brug /tid 22 [fast], /dato 14 marts 3 eller /tid nulstil.`);
        }
        if (cmd.action === "reset") {
          clock.reset();
          return reply(`Tiden følger naturen igen. Det er den ${when()}.`);
        }
        if (cmd.action === "jump") {
          if (!clock.jump(cmd.jump, cmd.freeze)) return reply("Kalenderen går fra år 1 til år 9999.");
          return reply(`Tiden er stillet for alle. Det er nu den ${when()}${clock.current.frozen !== null ? ", og tiden står stille" : ""}. Skriv /dato nulstil for at gå tilbage.`);
        }
        // "solopgang" og "solnedgang" er dagens egne, ikke altid kl. 6 og 18.
        const phase = cmd.sun ? sunTimes(clock.days())[cmd.sun] : cmd.phase;
        clock.set(phase, cmd.freeze);
        return reply(cmd.freeze ? `Klokken står fast på ${clockText(phase)} for alle. Skriv /tid nulstil for at slippe den.` : `Klokken er stillet til ${clockText(phase)} for alle og kører videre derfra.`);
      }
      case "craft":
      case "materials": {
        // Kun administratorerne: til afprøvning af fagene.
        if (!isGmAdmin(session.username)) return reply("Ukendt kommando. Skriv /hjælp for en oversigt.");
        if (cmd.kind === "craft") this.world.crafting.setLevel(client.sessionId, cmd.craft, cmd.level, cmd.grip);
        else this.world.crafting.stock(client.sessionId, cmd.n);
        return reply(cmd.kind === "craft" ? `${CRAFTS[cmd.craft].name} er sat til niveau ${cmd.level}.` : `Materialepungen er fyldt med ${cmd.n} af hver slags.`);
      }
      case "pact": {
        // Kun administratorerne: goblinernes fælles trussel (til afprøvning, 6.160).
        const world = getServices().world;
        if (!world || !isGmAdmin(session.username)) return reply("Ukendt kommando: /pagt. Skriv /hjælp for en oversigt.");
        if (cmd.set !== null) world.setGoblins(cmd.set);
        const g = world.state.goblins;
        return reply(g.pact !== null ? `Goblinpagten er sluttet. Styrke: ${Math.round(g.pact)} af 100.` : `Goblinernes trussel: ${Math.round(g.threat)} af 100.`);
      }
      case "invisible": {
        // Kun administratorerne: usynlig for monstre (de opdager og jagter dig ikke) og for andre spillere.
        if (!isGmAdmin(session.username)) return reply("Ukendt kommando: /usynlig. Skriv /hjælp for en oversigt.");
        const on = !session.player.state.invisible;
        this.setInvisible(session, on);
        return reply(on ? "Du er usynlig: monstre ser dig ikke, og andre spillere kan ikke se dig. Monstre, der allerede jagter dig, giver slip. Skriv /usynlig igen for at blive synlig." : "Du er synlig igen.");
      }
      case "goto": {
        // Kun administratorerne: gå direkte til en zone (til afprøvning), uden port og krav.
        if (!isGmAdmin(session.username)) return reply("Ukendt kommando: /gå. Skriv /hjælp for en oversigt.");
        if (!cmd.zone) {
          const { x, z } = session.player.body.state;
          return reply(`Du står på x ${Math.round(x)}, z ${Math.round(z)} i ${ZONES[this.state.zoneId as ZoneId].name}. Brug /gå x z for at teleportere i zonen eller /gå zone (${ZONE_IDS.join(", ")}).`);
        }
        const def = ZONES[cmd.zone];
        if (cmd.zone === this.state.zoneId) return reply(`Du er allerede i ${def.name}.`);
        reply(`Går til ${def.name} …`);
        void this.transferPlayer(client.sessionId, cmd.zone, { x: def.spawn.x, y: def.height(def.spawn.x, def.spawn.z), z: def.spawn.z, rotY: def.spawn.rotY });
        return;
      }
      case "bots":
        // Kun administratorerne, og kun på en udviklers egen maskine.
        if (!getServices().bots || !isGmAdmin(session.username)) return reply("Ukendt kommando: /bots. Skriv /hjælp for en oversigt.");
        void this.botCommand(client.sessionId, session, cmd, reply).catch((err) => {
          console.error("[bots]", err);
          reply("Kommandoen fejlede. Se serverens log.");
        });
        return;
      case "teleport":
        // Kun administratorerne: teleportér til et koordinat i den zone, man står i.
        if (!isGmAdmin(session.username)) return reply("Ukendt kommando: /gå. Skriv /hjælp for en oversigt.");
        return reply(this.world.teleport(client.sessionId, cmd.x, cmd.z));
      case "tell":
      case "reply": {
        const target =
          cmd.kind === "tell" ? this.findByName(cmd.to) : session.lastTellFrom ? this.findByName(session.lastTellFrom) : undefined;
        if (!target) {
          return reply(
            cmd.kind === "tell"
              ? `${cmd.to} er ikke online.`
              : session.lastTellFrom ? `${session.lastTellFrom} er ikke online.` : "Der er ingen at svare.",
          );
        }
        if (target.id === client.sessionId) return reply("Du kan ikke skrive til dig selv.");
        const msg = { from: name, to: target.name, text: cmd.text, channel: "tell" } satisfies ChatMessage;
        this.clients.getById(target.id)?.send(Msg.Chat, msg);
        client.send(Msg.Chat, msg);
        target.session.lastTellFrom = name;
        return;
      }
      case "group": {
        const members = this.groups.membersOf(client.sessionId);
        if (members.length === 0) return reply("Du er ikke i en gruppe. Brug /invite navn.");
        const msg = { from: name, text: cmd.text, channel: "group" } satisfies ChatMessage;
        for (const id of members) this.clients.getById(id)?.send(Msg.Chat, msg);
        return;
      }
      case "trade": {
        const target = this.findByName(cmd.name);
        if (!target) return reply(`${cmd.name} er ikke online her.`);
        const problem = this.trades.request(client.sessionId, target.id);
        if (problem) return reply(problem);
        return reply(`Du har bedt ${target.name} om at handle.`);
      }
      case "assist":
        return reply("Assist virker med tasten T (eller /assist i spillet).");
      case "invite": {
        const target = this.findByName(cmd.name);
        if (!target) return reply(`${cmd.name} er ikke online.`);
        const problem = this.groups.invite(client.sessionId, target.id);
        if (problem) return reply(problem);
        reply(`Du har inviteret ${target.name} til gruppen.`);
        const to = this.clients.getById(target.id);
        to?.send(Msg.Chat, {
          from: null,
          text: `${name} inviterer dig i en gruppe. Svar i vinduet, eller skriv /accept eller /decline.`,
        } satisfies ChatMessage);
        to?.send(Msg.GroupInvite, { from: name, seconds: INVITE_SECONDS } satisfies GroupInvite);
        return;
      }
      case "accept":
        return this.acceptInvite(client);
      case "decline":
        return this.declineInvite(client);
      case "leave":
        if (this.groups.membersOf(client.sessionId).length === 0) return reply("Du er ikke i en gruppe.");
        this.leaveGroup(client.sessionId, `${name} forlod gruppen.`);
        reply("Du forlod gruppen.");
        return;
      case "promote": {
        const target = this.findByName(cmd.name);
        const problem = target ? this.groups.promote(client.sessionId, target.id) : `${cmd.name} er ikke online.`;
        if (problem || !target) return reply(problem ?? "Det kan du ikke.");
        this.tellGroup(client.sessionId, `${name} overdrog lederskabet til ${target.name}.`);
        this.sendGroups(client.sessionId);
        return;
      }
      case "kick": {
        const target = this.findByName(cmd.name);
        const problem = target ? this.groups.kick(client.sessionId, target.id) : `${cmd.name} er ikke online.`;
        if (problem || !target) return reply(problem ?? "Det kan du ikke.");
        this.leaveGroup(target.id, `${target.name} blev smidt ud af gruppen.`, `${name} smed dig ud af gruppen.`);
        return;
      }
    }
  }

  /** Bottene snakker meget ved bålene, så dem hører man kun, når man er i nærheden. */
  private sayNearby(from: PlayerEntity, text: string) {
    const message: ChatMessage = { from: from.state.name, text, channel: "say" };
    for (const client of this.clients) {
      const at = this.sessions.get(client.sessionId)?.player.state;
      if (at && Math.hypot(at.x - from.state.x, at.z - from.state.z) < BOT_VOICE) client.send(Msg.Chat, message);
    }
  }

  /** /bots: start, stop og overvåg de simulerede spillere. */
  private async botCommand(id: string, session: ClientSession, cmd: Extract<ChatCommand, { kind: "bots" }>, reply: (text: string) => void) {
    const bots = getServices().bots!;
    switch (cmd.action) {
      case "status":
        return bots.overview().forEach(reply);
      case "list":
        return bots.list().forEach(reply);
      case "info":
        return bots.info(cmd.who).forEach(reply);
      case "lore":
        return bots.knowledge(cmd.who).forEach(reply);
      case "start":
        reply("Gør bottene klar …");
        return reply(await bots.start(cmd.n ?? undefined));
      case "stop":
        return reply(await bots.stop());
      case "clear":
        return reply(await bots.clear());
      case "follow":
        reply(bots.follow(session.username, cmd.who));
        return this.followBots();
      case "goto": {
        const at = bots.locate(cmd.who);
        if (typeof at === "string") return reply(at);
        reply(`Går til ${at.name} …`);
        return this.sendTo(id, at);
      }
    }
  }

  /** Flytter spilleren til et punkt, også i en anden zone. */
  private sendTo(id: string, at: { zone: ZoneId; x: number; z: number }) {
    if (at.zone === this.state.zoneId) return void this.world.teleport(id, at.x + 2, at.z + 2);
    void this.transferPlayer(id, at.zone, { x: at.x + 2, y: ZONES[at.zone].height(at.x + 2, at.z + 2), z: at.z + 2, rotY: 0 });
  }

  private followBots() {
    const { bots } = getServices();
    if (!bots) return;
    for (const [id, session] of this.sessions) {
      if (session.transfer || session.player.bot) continue;
      const at = bots.followed(session.username);
      const { x, z } = session.player.state;
      if (at && (at.zone !== this.state.zoneId || Math.hypot(at.x - x, at.z - z) > FOLLOW_BOT_DISTANCE)) this.sendTo(id, at);
    }
  }

  private acceptInvite(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    const name = session.player.state.name;
    const problem = this.groups.accept(client.sessionId);
    client.send(Msg.GroupInvite, null);
    if (problem) return client.send(Msg.Chat, { from: null, text: problem } satisfies ChatMessage);
    this.tellGroup(client.sessionId, `${name} er kommet med i gruppen.`);
    this.sendGroups(client.sessionId);
  }

  private declineInvite(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    const inviter = this.groups.pendingFrom(client.sessionId);
    const problem = this.groups.decline(client.sessionId);
    client.send(Msg.GroupInvite, null);
    if (problem) return client.send(Msg.Chat, { from: null, text: problem } satisfies ChatMessage);
    client.send(Msg.Chat, { from: null, text: "Du afviste invitationen." } satisfies ChatMessage);
    if (inviter) {
      this.clients.getById(inviter)?.send(Msg.Chat, {
        from: null,
        text: `${session.player.state.name} afviste din invitation.`,
      } satisfies ChatMessage);
    }
  }

  private receiveTrade(client: Client, payload: unknown) {
    const a = payload as Partial<TradeAction> | null;
    const id = client.sessionId;
    let problem: string | null = null;
    switch (a?.op) {
      case "request":
        problem = typeof a.to === "string" ? this.trades.request(id, a.to) : "Den spiller findes ikke her.";
        break;
      case "accept":
        problem = this.trades.accept(id);
        break;
      case "cancel":
        this.trades.cancel(id);
        break;
      case "offer":
        problem = this.trades.offer(id, a.items, a.copper);
        break;
      case "confirm":
        problem = this.trades.confirm(id, a.on === true);
        break;
    }
    if (problem) client.send(Msg.Notice, { text: problem } satisfies Notice);
  }

  /** Bankboksen: hver handling kræver, at man står hos en bankør. */
  private receiveBank(client: Client, payload: unknown) {
    const id = client.sessionId;
    const session = this.sessions.get(id);
    if (!session) return;
    const { banks } = getServices();
    const { accountId, player } = session;
    const a = (payload && typeof payload === "object" ? payload : {}) as Partial<Record<string, unknown>>;
    const notice = (text: string) => client.send(Msg.Notice, { text } satisfies Notice);
    const close = () => {
      banks.close(accountId, id);
      client.send(Msg.Bank, null);
    };
    if (a.op === "close") return close();
    // På vej gennem en port er figuren allerede gemt i den næste zone.
    const problem = session.transfer ? "Det kan du ikke." : this.world.bankProblem(id, a.npc);
    if (problem) {
      notice(problem);
      return close();
    }
    if (a.op === "open") {
      const npc = a.npc as string;
      void banks
        .open(accountId, id, (data) => {
          if (this.sessions.get(id) === session) this.clients.getById(id)?.send(Msg.Bank, { npc, ...data } satisfies BankSnapshot);
        })
        .catch((err) => {
          console.error(`[zone:${this.state.zoneId}] Kunne ikke hente bankboksen:`, err);
          notice("Banken kan ikke finde din boks lige nu. Prøv igen om lidt.");
        });
      return;
    }
    const failed = banks.act(accountId, id, a, player.inventory, () => this.unitOf(session));
    if (failed) notice(failed);
    this.sendInventory(id);
  }

  private setInvisible(session: ClientSession, on: boolean) {
    session.player.state.invisible = on;
    if (on) {
      invisibleAdmins.add(session.username);
      this.world.releaseMonsters(session.player.id);
    } else invisibleAdmins.delete(session.username);
  }

  private findByName(name: string): { id: string; name: string; session: ClientSession } | undefined {
    const wanted = name.toLocaleLowerCase("da");
    for (const [id, session] of this.sessions) {
      if (session.player.state.name.toLocaleLowerCase("da") === wanted) return { id, name: session.player.state.name, session };
    }
    return undefined;
  }

  /** En systembesked til alle i ens gruppe. */
  private tellGroup(session: string, text: string) {
    for (const id of this.groups.membersOf(session)) {
      this.clients.getById(id)?.send(Msg.Chat, { from: null, text } satisfies ChatMessage);
    }
  }

  /** Tager en spiller ud af sin gruppe, fortæller de andre det, og opdaterer alles gruppevisning. */
  private leaveGroup(session: string, toGroup: string, toLeaver?: string) {
    const { remaining, disbanded } = this.groups.leave(session);
    const stayers = [...remaining, ...disbanded];
    for (const id of stayers) {
      this.clients.getById(id)?.send(Msg.Chat, { from: null, text: toGroup } satisfies ChatMessage);
      if (disbanded.includes(id)) {
        this.clients.getById(id)?.send(Msg.Chat, { from: null, text: "Gruppen er opløst." } satisfies ChatMessage);
      }
    }
    const leaver = this.clients.getById(session);
    if (leaver) {
      if (toLeaver) leaver.send(Msg.Chat, { from: null, text: toLeaver } satisfies ChatMessage);
      leaver.send(Msg.Group, null);
    }
    for (const id of disbanded) this.clients.getById(id)?.send(Msg.Group, null);
    for (const id of remaining) this.sendGroups(id);
  }

  private groupSnapshot(session: string): GroupSnapshot | null {
    const group = this.groups.groupOf(session);
    if (!group) return null;
    const nameOf = (id: string) => this.sessions.get(id)?.player.state.name ?? "";
    return {
      leader: nameOf(group.leader),
      members: group.members.flatMap((id) => {
        const st = this.sessions.get(id)?.player.state;
        return st ? [{ id, name: st.name, level: st.level, hp: st.hp, maxHp: st.maxHp, resource: st.resource, maxResource: st.maxResource, model: st.model, statuses: st.statuses, dead: st.dead }] : [];
      }),
    };
  }

  /** Sender gruppevisningen til alle i `session`s gruppe (ændringer og ca. hvert sekund for livspoint). */
  private sendGroups(session: string) {
    const snapshot = this.groupSnapshot(session);
    if (!snapshot) return;
    for (const id of this.groups.membersOf(session)) this.clients.getById(id)?.send(Msg.Group, snapshot);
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

  /** Skade givet og healing modtaget af spillere tæller i verdenstilstanden (monstres angreb gør ikke). */
  private tallyCombat(event: CombatEvent) {
    const world = getServices().world;
    if (!world || event.v <= 0) return;
    const real = (id: string) => this.sessions.get(id)?.player.bot === false;
    if (event.k === "damage" && real(event.s)) world.damage(event.v);
    else if (event.k === "heal" && real(event.t)) world.healing(event.v);
  }

  /** Sætter en begivenheds bølge af monstre ud, hvis stedet er i denne zone og monstrene findes. */
  private startEventWave(e: ActiveEvent) {
    if (e.zone !== this.world.zone.id || !e.spawn) return;
    if (e.spawn.members.some((m) => !MONSTERS[m.kind])) return;
    this.world.addSpawns([e.spawn]);
  }

  private sendHome(playerId: string) {
    const player = this.sessions.get(playerId)?.player;
    if (player) this.clients.getById(playerId)?.send(Msg.Home, { point: player.respawnPoint, fire: this.world.campfires.homeId(player) } satisfies HomeMessage);
  }

  private sendHouses(playerId: string) {
    const session = this.sessions.get(playerId);
    const world = getServices().world;
    if (!session || !world) return;
    const snapshot: HouseSnapshot = { house: session.player.house.house, rep: { ...session.player.house.rep }, world: world.summary() };
    this.clients.getById(playerId)?.send(Msg.Houses, snapshot);
  }

  private sendFactions(playerId: string) {
    const session = this.sessions.get(playerId);
    if (!session) return;
    const snapshot: FactionSnapshot = { standings: { ...session.player.standings } };
    this.clients.getById(playerId)?.send(Msg.Factions, snapshot);
  }

  private sendSkills(playerId: string) {
    const player = this.sessions.get(playerId)?.player;
    if (player) this.clients.getById(playerId)?.send(Msg.Skills, player.skills);
  }

  private progressOf(session: ClientSession): CharacterProgress {
    const { player } = session;
    const position = session.transfer
      ? { zone: session.transfer.zone, ...session.transfer.pos }
      : { zone: this.state.zoneId, ...this.world.savePosition(player) };
    return {
      id: session.characterId,
      position,
      level: player.state.level,
      xp: player.state.xp,
      // Fremmanede ting (den magiske fakkel) følger med gennem en port, men ikke ud af spillet.
      inventory: session.transfer ? player.inventory.toJSON() : withoutConjured(player.inventory.toJSON()),
      quests: player.quests.toJSON(),
      attributes: { ...player.spent },
      spec: player.spec,
      actionBar: player.actionBar,
      factions: { ...player.standings },
      house: structuredClone(player.house),
      respawnPoint: player.respawnPoint,
      skills: structuredClone(player.skills),
    };
  }

  /**
   * En figur gik gennem en port til en anden zone: gemmes dér (så næste rum finder den
   * på rette sted), og klienten får besked om at gå ind i det nye rum.
   */
  private async transferPlayer(playerId: string, zone: ZoneId, pos: Position) {
    const session = this.sessions.get(playerId);
    if (!session) return;
    session.transfer = { zone, pos };
    await this.save([session]);
    const client = this.clients.getById(playerId);
    if (!client) return;
    client.send(Msg.Transfer, { zone });
    // Klienten forlader selv rummet; gør den ikke, gør vi det.
    this.clock.setTimeout(() => client.leave(LeaveCode.ZoneTransfer), TRANSFER_GRACE_MS);
  }

  private async saveAll() {
    await this.save([...this.sessions.values()]);
  }

  private unitOf(session: ClientSession): SaveUnit {
    return { accountId: session.accountId, progress: this.progressOf(session) };
  }

  /** Alt gemmes gennem bankens kø, så rækkefølgen holder. */
  private async save(sessions: readonly ClientSession[]) {
    await getServices().banks.save(sessions.map((s) => this.unitOf(s)));
  }
}

function isUsablePosition(p: CharacterPosition, zone: ZoneId): boolean {
  const finite = [p.x, p.y, p.z, p.rotY].every(Number.isFinite);
  const limit = ZONES[zone].size / 2 - SAVED_COORD_MARGIN;
  return finite && p.zone === zone && Math.abs(p.x) <= limit && Math.abs(p.z) <= limit && p.y > -20;
}

import {
  ABILITIES,
  CROSS_DEEDS,
  CROSS_RIDDLES,
  FAR_SHOT,
  LINE_LEVEL,
  NPCS,
  SPARRING_KIND,
  STATUSES,
  angleFrom,
  noEnemy,
  openingMet,
  BEHIND_ANGLE,
  OPENING_WINDOW,
  canTrain,
  coinText,
  crossReady,
  freePoints,
  isMeleeAbility,
  lineTitle,
  npcZone,
  ranksProblem,
  readRanks,
  retrainCost,
  type AbilityDef,
  type AbilityId,
  type LineRanks,
  type LinesRequest,
  type NpcDef,
  type OpeningContext,
  type ZoneId,
} from "@onlinerpg/shared";
import type { MonsterEntity } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";

/**
 * Linjerne på serveren (6.177): træning hos en træner, prøven mod øvelsesfægterne, åbningerne i kampen og gåderne,
 * der afslører krydsstilene. Tallene og reglerne står i shared/combat/lines.ts.
 */

/** Så langt (m) fra træneren kan man gå, før prøven slutter. */
export const TRIAL_RANGE = 30;
/** Et kast skal følges op så hurtigt (s) for at løse gåden om Kast og træk. */
const PULL_SECONDS = 3;
/** Så mange skal være forgiftede på én gang for at løse gåden om Giftsky. */
const CLOUD_VICTIMS = 3;
/** Øvelsesfægterne står så langt (m) fra træneren og har så meget plads mellem sig. */
const PARTNER_DISTANCES = [5.5, 7.5, 9.5];
const PARTNERS = 3;
const PARTNER_GAP = 3;

export interface TrainingHost {
  readonly zoneId: ZoneId;
  readonly time: number;
  readonly monstersById: ReadonlyMap<string, MonsterEntity>;
  /** Zonen har NPC'er, og spilleren kan handle med denne (afstand, vrede, krav); ellers hvorfor ikke. */
  npcProblem(npc: NpcDef, player: PlayerEntity): string | null;
  cancelCast(player: PlayerEntity): void;
  notice(playerId: string, text: string): void;
  log(playerId: string, text: string): void;
  /** Linjerne eller pungen er ændret. */
  changed(playerId: string): void;
  trial(playerId: string, ranks: LineRanks | null): void;
}

export class Training {
  constructor(private readonly host: TrainingHost) {}

  /** Træner, prøver eller stopper prøven. Returnerer en besked til spilleren. */
  request(player: PlayerEntity, payload: unknown): string | null {
    const { op, npc: npcId, ranks: raw } = (payload ?? {}) as Partial<LinesRequest>;
    if (op === "stop") return this.endTrial(player) ? "Prøven er slut. Du har dine egne linjer igen." : null;
    const npc = typeof npcId === "string" && Object.hasOwn(NPCS, npcId) ? NPCS[npcId] : undefined;
    if (!npc?.trainer || npcZone(npc) !== this.host.zoneId) return "Det kan ikke læres her.";
    const problem = this.host.npcProblem(npc, player);
    if (problem) return problem;
    if (player.state.dead) return "Du er død.";
    const ranks = readRanks(raw);
    if (!ranks) return "De linjer findes ikke.";
    const level = player.state.level;
    const wrong = ranksProblem(player.model, ranks, level);
    if (wrong) return wrong;
    if (op === "try") return this.startTrial(player, npc, ranks);
    if (op !== "learn") return null;

    const own = player.ownLines;
    const cost = retrainCost(own.ranks, ranks, level);
    if (player.inventory.copper < cost) return `Du mangler penge: det koster ${coinText(cost)} at træne om.`;
    this.endTrial(player);
    this.host.cancelCast(player);
    player.inventory.copper -= cost;
    player.skills.lines = { ranks, found: own.found };
    player.applyEquipment();
    this.host.changed(player.id);
    const title = lineTitle(ranks);
    return `${title ? `Du er nu ${title}.` : "Du har glemt dine linjer."}${cost > 0 ? ` (−${coinText(cost)})` : ""}`;
  }

  private startTrial(player: PlayerEntity, npc: NpcDef, ranks: LineRanks): string {
    for (const m of this.host.monstersById.values()) if (m.alive && !isSparring(m) && m.aggro.has(player.id)) return "Du er i kamp.";
    this.host.cancelCast(player);
    player.trial = { ranks, x: npc.x, z: npc.z };
    player.state.auto = "";
    player.applyEquipment();
    this.host.trial(player.id, ranks);
    return "Prøv dig frem mod øvelsesfægterne her ved siden af. Intet er gemt, før du siger til.";
  }

  endTrial(player: PlayerEntity): boolean {
    if (!player.trial) return false;
    this.host.cancelCast(player);
    player.trial = null;
    player.applyEquipment();
    this.host.trial(player.id, null);
    return true;
  }

  /** Går man væk fra træneren, slutter prøven. */
  update(player: PlayerEntity) {
    const t = player.trial;
    if (!t || Math.hypot(player.body.state.x - t.x, player.body.state.z - t.z) <= TRIAL_RANGE) return;
    this.endTrial(player);
    this.host.notice(player.id, "Du gik fra prøvepladsen. Du har dine egne linjer igen.");
  }

  /** Er der point til overs, siger vi det: tydeligt ved et nyt niveau, ellers stille i chatten. */
  remind(player: PlayerEntity, loud: boolean) {
    const own = player.ownLines;
    const { level } = player.state;
    if (level < LINE_LEVEL || !canTrain(player.model, own.ranks, level)) return;
    const text = `Du har ${freePoints(own.ranks, level)} point til dine linjer. Træn dem hos Torvald i Lindevang eller Thora i Floddal.`;
    if (loud) this.host.notice(player.id, text);
    else this.host.log(player.id, text);
  }

  // --- Kampen ---

  /** Kampen set fra spilleren, som åbningerne læser den. `ally` er den, en venlig evne ville gælde. */
  context(player: PlayerEntity, target: MonsterEntity | null, ally: PlayerEntity = player): OpeningContext {
    const used = player.lastUsed;
    const self = {
      reactionAgo: this.host.time - player.reactedAt,
      used: used?.ability ?? null,
      usedKind: used ? ABILITIES[used.ability].kind : null,
      usedAgo: used ? this.host.time - used.at : Infinity,
      health: player.state.hp / player.state.maxHp,
      allyHealth: ally.state.hp / ally.state.maxHp,
    };
    if (!target) return { ...noEnemy, ...self };
    const last = player.lastStrike?.target === target.id ? player.lastStrike : null;
    return {
      ...self,
      last: last?.ability ?? null,
      lastThrown: !!last && !!ABILITIES[last.ability].projectile,
      lastAgo: last ? this.host.time - last.at : Infinity,
      venoms: target.statuses.venoms,
      marks: target.statuses.marks,
      angle: angleFrom(target.body.state, player.body.state),
      aside: target.state.target !== player.id,
    };
  }

  /** Spilleren undveg, parerede eller greb slaget med skjoldet: det åbner for reaktionerne. */
  reacted(player: PlayerEntity) {
    player.reactedAt = this.host.time;
    player.evadedAt = this.host.time;
  }

  /**
   * En evne har ramt: husk den til kæderne, og se, om den løste en gåde. `before` er kampen, som den var lige før
   * slaget, og `distance` afstanden.
   */
  struck(player: PlayerEntity, ability: AbilityDef, target: MonsterEntity, before: OpeningContext, distance: number) {
    player.lastStrike = { ability: ability.id, target: target.id, at: this.host.time };
    if (player.trial) return;
    const melee = isMeleeAbility(ability);
    const behind = before.angle >= BEHIND_ANGLE;
    if (ability.line === "blades" && before.venoms >= 2) this.find(player, "twin_bite");
    if (melee && behind && this.host.time - player.evadedAt <= OPENING_WINDOW) this.find(player, "double_shadow");
    if (melee && before.lastThrown && before.lastAgo <= PULL_SECONDS) this.find(player, "throw_pull");
    if (ability.id === "garrote" && behind && before.venoms > 0) this.find(player, "choked_scream");
    if (ability.projectile && before.aside && !target.fought.has(player.id) && distance >= FAR_SHOT) this.find(player, "shadow_shot");
  }

  /** En evne er brugt: husk den til det næste, og se, om den løste en af de nye klassers gåder. `before` er kampen lige før. */
  used(player: PlayerEntity, ability: AbilityDef, before: OpeningContext) {
    player.lastUsed = { ability: ability.id, at: this.host.time };
    if (player.trial || !ability.line) return;
    for (const [id, deed] of Object.entries(CROSS_DEEDS)) if (deed.line === ability.line && openingMet(deed.when, before)) this.find(player, id as AbilityId);
  }

  /** En gift er lagt på: hoster de tre? */
  poisoned(player: PlayerEntity) {
    const own = player.ownLines;
    if (player.trial || own.found.includes("poison_cloud") || !crossReady("poison_cloud", own.ranks)) return;
    let n = 0;
    for (const m of this.host.monstersById.values()) if (m.alive && m.statuses.list().some((s) => STATUSES[s.id].venom && s.source === player.id)) n++;
    if (n >= CLOUD_VICTIMS) this.find(player, "poison_cloud");
  }

  /** En gåde er løst: krydsstilen er spillerens for altid. */
  private find(player: PlayerEntity, id: AbilityId) {
    const own = player.ownLines;
    if (own.found.includes(id) || !crossReady(id, own.ranks)) return;
    player.skills.lines = { ranks: own.ranks, found: [...own.found, id] };
    const { name } = ABILITIES[id];
    this.host.notice(player.id, `Du har fundet krydsstilen ${name}!`);
    this.host.log(player.id, `»${CROSS_RIDDLES[id]}« Nu forstår du gåden. ${name} står i din evnebog.`);
    this.host.changed(player.id);
  }
}

export const isSparring = (m: MonsterEntity): boolean => m.def.kind === SPARRING_KIND;

/** Pladserne til øvelsesfægterne: tre frie steder med plads imellem i en bue omkring træneren, helst foran. */
export function sparringSpots(
  trainer: { x: number; z: number; rotY: number },
  free: (p: { x: number; z: number }) => boolean,
): Array<{ x: number; z: number; rotY: number }> {
  const out: Array<{ x: number; z: number; rotY: number }> = [];
  for (const distance of PARTNER_DISTANCES) {
    for (let i = 0; i < 24 && out.length < PARTNERS; i++) {
      const turn = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 12);
      const angle = trainer.rotY + turn;
      const p = { x: trainer.x + Math.sin(angle) * distance, z: trainer.z + Math.cos(angle) * distance };
      if (!free(p) || out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < PARTNER_GAP)) continue;
      out.push({ ...p, rotY: angle + Math.PI });
    }
  }
  return out;
}

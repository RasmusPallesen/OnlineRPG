import {
  CharacterBody,
  Inventory,
  PlayerState,
  StatusSet,
  QuestLog,
  characterStats,
  encodeAppearance,
  type Appearance,
  type AbilityId,
  type BarSlot,
  type SpecId,
  type Attributes,
  type CharacterStats,
  type CharacterModel,
  type InventoryData,
  type QuestLogData,
  type ItemStats,
  type SequencedInput,
  type Standings,
  baseStandings,
  emptyHouseData,
  type HouseData,
  emptySkills,
  type Rune,
  type Skills,
  hasLines,
  linesFor,
  type LineRanks,
  type Lines,
  withTonics,
} from "@onlinerpg/shared";
import { wornRunes } from "./runes";

/** Hvor mange simuleringstrin en spiller må "spare op" (se ZoneWorld.tickPlayer). */
export const MAX_STEP_CREDIT = 30;

export interface PlayerInit {
  name: string;
  model: CharacterModel;
  level: number;
  xp: number;
  inventory: InventoryData;
  quests: QuestLogData;
  /** Fordelte attributpoint (allerede renset, se sanitizeAttributes). */
  attributes: Attributes;
  /** Valgt specialisering (allerede renset). */
  spec: SpecId | null;
  /** Gemt handlingslinje (renset), eller null. */
  actionBar: Array<BarSlot | null> | null;
  /** Anseelse hos fraktionerne (renset); udeladt = startværdier. */
  factions?: Standings;
  /** Hus og husomdømme (renset); udeladt = intet hus. */
  house?: HouseData;
  /** Valgt udseende (renset); udeladt eller null = klassens standardfigur. */
  appearance?: Appearance | null;
  /** Hjemstenen, man genopstår ved; udeladt eller null = zonens startplads. */
  respawnPoint?: string | null;
  /** Trænede færdigheder (rensede); udeladt = ingen øvelse. */
  skills?: Skills;
}

/** En spiller i zonen: synkroniseret state, fysik og serverens egen bogføring. */
export class PlayerEntity {
  readonly state = new PlayerState();

  // Bevægelse
  queue: SequencedInput[] = [];
  lastReceivedSeq = 0;
  credit = MAX_STEP_CREDIT;
  ticksWithoutInput = 0;

  /** En simuleret spiller (/bots): dens bedrifter tæller ikke med i verdens tilstand. */
  bot = false;

  // Kamp (tider i zonens sekunder)
  /** Er på vej til en anden zone (en port er brugt); ingen flere porte, før rummet er forladt. */
  transferring = false;
  /** Klienten indlæser stadig scenen: til dette tidspunkt (zonens tid) opdager monstrene ikke spilleren (6.168). */
  arrivingUntil = -Infinity;
  gcdUntil = 0;
  readonly cooldowns = new Map<AbilityId, number>();
  lastCombatAt = -Infinity;
  /** Sidst figuren brugte en evne, også en venlig (tæller som at være med i gruppens kampe). */
  lastAbilityAt = -Infinity;
  diedAt = 0;
  /** Brøkdele af regenererede livspoint og energi/mana, der endnu ikke er lagt til. */
  regenPool = 0;
  resourcePool = 0;
  potionReadyAt = 0;
  /** Før dette tidspunkt kan et monster ikke tage kontrollen (bedøve, fastholde, gøre tavs) fra spilleren igen. */
  controlFreeAt = 0;
  /** Zonens tid, hvor han kan bringes til at vakle igen (6.157). */
  staggerFreeAt = 0;
  /** Buffs på spilleren (skjolde, helbredelse over tid ...). */
  readonly statuses = new StatusSet();
  /** Kombinationspoint (Skygge) og hvornår de forsvinder uden ny opbygning. */
  combo = 0;
  comboUntil = 0;
  /** Hvornår næste automatiske slag er klar, hvilket våben det blev regnet ud for, og hvornår der sidst blev sagt noget om det. */
  nextSwingAt = 0;
  swingWeapon = "";
  autoNoticeAt = 0;
  /** Evnen der castes lige nu (bevægelse afbryder). */
  cast: { ability: AbilityId; targetId: string; endsAt: number } | null = null;

  // Udstyr
  readonly inventory: Inventory;
  /** Bonusser fra det man har på (opdateres af applyEquipment). */
  stats!: ItemStats;
  /** Afledte værdier: liv, energi/mana, skade, undvigelse ... (opdateres af applyEquipment). */
  character!: CharacterStats;
  /** Frie attributpoint man har fordelt. */
  spent: Attributes;
  /** Anseelse hos hver fraktion. */
  readonly standings: Standings;
  /** Huset man tilhører, og omdømmet hos husene. */
  readonly house: HouseData;

  readonly quests: QuestLog;
  /** Den seneste evne, der ramte, hvem den ramte og hvornår (til kæderne, 6.177). */
  lastStrike: { ability: AbilityId; target: string; at: number } | null = null;
  /** Hvornår man sidst undveg eller parerede. En reaktion bruger åbningen op; gåderne ser på `evadedAt`. */
  reactedAt = -Infinity;
  evadedAt = -Infinity;
  /** Linjer, der prøves af hos en træner (gemmes ikke), og hvor træneren står. */
  trial: { ranks: LineRanks; x: number; z: number } | null = null;
  /** Valgt specialisering. En Skygge beholder den fra før linjerne, men den bruges kun til at finde linjerne første gang. */
  spec: SpecId | null;
  /** Handlingslinjen, som klienten har sat den op. */
  actionBar: Array<BarSlot | null> | null;
  /** Hjemstenen, man har valgt at genopstå ved (RESPAWN_POINTS), eller null. */
  respawnPoint: string | null;
  /** Færdigheder, der trænes ved brug (6.159). */
  readonly skills: Skills;
  /** Runerne på det, man har på (opdateres af applyEquipment), og hvornår de kan virke igen (6.163). */
  runes: Rune[] = [];
  runeReadyAt = 0;
  runeLowAt = 0;
  /** Monstre, man har læst sporene af, og hvornår (zonens tid). */
  readonly tracked = new Map<string, number>();

  constructor(
    readonly id: string,
    readonly model: CharacterModel,
    readonly body: CharacterBody,
    init: PlayerInit,
  ) {
    const s = this.state;
    s.name = init.name;
    s.model = init.model;
    s.appearance = encodeAppearance(init.appearance ?? null);
    s.ack = 0;
    s.level = init.level;
    s.xp = init.xp;
    s.dead = false;
    s.combo = 0;
    s.statuses = "";
    this.inventory = new Inventory(init.inventory, init.model);
    this.quests = new QuestLog(init.quests);
    this.spent = { ...init.attributes };
    this.standings = { ...baseStandings(), ...init.factions };
    this.house = init.house ? structuredClone(init.house) : emptyHouseData();
    this.spec = init.spec;
    this.actionBar = init.actionBar;
    this.respawnPoint = init.respawnPoint ?? null;
    this.skills = init.skills ? structuredClone(init.skills) : emptySkills();
    if (hasLines(init.model)) this.skills.lines = linesFor(init.model, init.level, init.spec, this.skills.lines)!;
    s.spec = hasLines(init.model) ? "" : (init.spec ?? "");
    s.auto = "";
    s.target = "";
    this.applyEquipment();
    s.hp = s.maxHp;
    // Raseri starter på nul; energi og mana er fulde.
    s.resource = this.character.resource === "rage" ? 0 : s.maxResource;
    this.syncFromBody();
  }

  /**
   * Genberegner bonusser, afledte værdier og det synlige udstyr efter en
   * ændring i udstyr, niveau eller attributter. Liv og energi/mana over det
   * nye max skæres af.
   */
  applyEquipment() {
    const s = this.state;
    const eq = this.inventory.equipment;
    this.stats = withTonics(this.inventory.stats(), this.skills.tonics, Date.now());
    this.runes = wornRunes(this);
    this.character = characterStats(this.model, s.level, this.spent, this.stats, !!eq.mainHand, this.spec, this.lines ?? undefined);
    s.maxHp = this.character.maxHp;
    s.hp = Math.min(s.hp, s.maxHp);
    s.maxResource = this.character.maxResource;
    s.resource = Math.min(s.resource, s.maxResource);
    s.mainHand = eq.mainHand ?? "";
    s.offHand = eq.offHand ?? "";
    s.head = eq.head ?? "";
    s.chest = eq.chest ?? "";
    s.legs = eq.legs ?? "";
    for (const slot of ["shoulders", "back", "arms", "hands", "waist", "feet"] as const) s[slot] = eq[slot] ?? "";
  }

  /** Figurens egne linjer, eller null for en klasse uden linjer. */
  get ownLines(): Lines | null {
    return linesFor(this.model, this.state.level, this.spec, this.skills.lines);
  }

  /** Linjerne, der gælder lige nu: dem, man prøver, eller ens egne. */
  get lines(): Lines | null {
    const own = this.ownLines;
    return own && this.trial ? { ranks: this.trial.ranks, found: own.found } : own;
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
    s.vx = b.vx;
    s.vz = b.vz;
    s.grounded = b.grounded;
    s.locomotion = b.locomotion;
  }
}

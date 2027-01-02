import type { FactionId } from "../factions";
import type { CharacterModel } from "../constants";
import type { Season } from "../world/season";
import { DEFAULT_MONSTERS } from "./monsterSeed";
import { foeModel, isHumanFoe } from "./foePeople";
import { goblinModel, isGoblin } from "./goblinLooks";
import { CLASS_SUPPORT, type MonsterMind, type SupportSpell } from "./tactics";

/**
 * Monstre. Definitionerne ligger i databasen (tabellen `monsters`), hentes af serveren
 * ved start og sendes til klienterne; koden kender ingen konkrete monstre.
 * Modellerne er KayKit Skeletons (samme skelet som spillerne).
 */

/** Et monsters id (række i databasen), fx "skeleton_minion". */
export type MonsterKind = string;

export interface MonsterDef {
  kind: MonsterKind;
  name: string;
  level: number;
  maxHp: number;
  /** Skade pr. angreb. */
  damage: readonly [number, number];
  /** Angrebsafstand i meter. */
  attackRange: number;
  /** Sekunder mellem angreb. */
  attackInterval: number;
  /** Afstand hvor monstret selv angriber en spiller. */
  aggroRadius: number;
  /** Erfaring for et drab (før justering for niveauforskel). */
  xp: number;
  /** Animation ved angreb og evt. projektil. */
  attackAnimation: string;
  projectile?: MonsterProjectile;
  /** Modelfilen (uden .glb), hvis den ikke hedder det samme som typen. */
  model?: string;
  /**
   * Flere udseender (modelfiler) for samme monster, fx frostalfernes mand og kvinde. Klienten vælger ét ud fra
   * monstrets id (se monsterModelFor); `model` bruges kun, hvis listen mangler.
   */
  models?: string[];
  /** Fraktionen monstret tilhører (anseelse, social aggro). */
  faction: FactionId;
  /** Hvor langt væk (meter) andre af samme fraktion kommer til hjælp, når det går til angreb. 0 = kalder ikke. */
  socialRadius?: number;
  /** Størrelse i forhold til et almindeligt skelet. */
  scale?: number;
  /** En særlig fjende (kaptajn, konge): navnet vises i guld og den er svær. */
  elite?: boolean;
  /** En sjælden variant af en almindelig fjende: navnet vises i lilla, og den bærer og taber bedre ting. */
  rare?: boolean;
  /** Gange chancen for at den bærer udstyr (GEAR_CARRY_CHANCE) og for at fast udstyr falder (GEAR_DROP_CHANCE). */
  dropBoost?: number;
  /** Sekunder fra den dør, til den dukker op igen (ellers MONSTER_RESPAWN_SECONDS). */
  respawn?: number;
  /** Id på den sjældne variant, en plads med dette monster kan fødes som (se rareChance). */
  rareVariant?: MonsterKind;
  /** Chancen (pr. fødsel) for den sjældne variant; standard RARE_SPAWN_CHANCE. */
  rareChance?: number;
  /** Menneskemonstre: klasserne monstret kan fødes som (én trækkes ved fødslen; den styrer angreb og udstyr). */
  classes?: CharacterModel[];
  /** Hvor langt (meter) monstret vandrer fra sin plads, når det ikke kæmper (ellers 4). */
  roam?: number;
  /** Fast fart i forhold til normal (0,2-1; fx 0,6 for en zombie). Sænkende statuser ganges oveni. */
  speed?: number;
  /** En status, et ramt angreb kan lægge på spilleren (fx zombiens pest). `chance` 0-1; `duration` i sekunder (ellers statusens egen). */
  onHit?: MonsterOnHit;
  /** Andel (0-1) af den skade, monstret gør, det selv bliver helbredt for (vampyrernes blodsug). */
  leech?: number;
  /** Særlige evner (fangekælderen, 6.99): sover skjult, kædetræk, bossfaser, kun om natten. */
  traits?: MonsterTraits;
}

/** Særlige evner for enkelte monstre. Ligger som JSON i databasen (kolonnen `traits`). */
export interface MonsterTraits {
  /**
   * Monstret sover skjult (usynligt og kan ikke vælges) til en fjendtlig spiller kommer inden for `radius` meter,
   * eller en anden fra dets fraktion vækker det (MonsterPhase.wake). `say` råbes, når det vågner.
   */
  dormant?: { radius: number; say?: string };
  /** Kædetræk: trækker målet hen foran sig, når det står mellem 5 meter og `range` væk (højst hvert `cooldown` sekund). */
  pull?: { range: number; cooldown: number };
  /** Faser efter livet: hver begynder, når livet første gang er nede på `at` (andel; 1 = ved kampens start). */
  phases?: MonsterPhase[];
  /**
   * Et sky dyr (6.145): løber, når en spiller kommer inden for `radius` meter, og får flokken med. Efter en spurt må det
   * hvile, så det kan indhentes. Bliver det ramt, løber det først og slår siden fra sig; med `bold` vender det sig straks.
   */
  skittish?: { radius: number; bold?: boolean };
  /**
   * Værner om sit revir (6.156): ser det en fremmed inden for `radius` meter, stopper det op, vender sig og truer
   * (`say`). Går man ikke væk igen, eller kommer man helt tæt på, går det til angreb.
   */
  territorial?: { radius: number; say: string };
  /**
   * Et menneske, der er ved at blive til et dyr (6.200): er livet nede på `at` (andel), bliver det til monsteret `into`
   * med den samme andel af livet og siger først en af linjerne i `say`. Giver det op og går hjem, bliver det menneske igen.
   * Med `moon` sker det kun, når månen er fuld eller næsten fuld (6.201, nearFullMoon); ellers kæmper det videre som menneske.
   */
  turns?: { at: number; into: MonsterKind; say: string[]; moon?: boolean };
  /** Danser, når det er i fred (ellepigerne, Territory.dance). */
  dances?: boolean;
  /** Arter, dyret selv jager, når det har fred for spillere (ulvene jager hjortene). */
  hunts?: MonsterKind[];
  /** Det, væsnet siger (i en taleboble på klienten), når man går forbi uden at være dets fjende. */
  chatter?: Array<{ say: string; season?: Season }>;
  /** Findes kun om natten i spillets døgn: dukker op ved nattens begyndelse og forsvinder om dagen, hvis ingen kæmper med det. */
  nightOnly?: boolean;
  /**
   * Vagt (6.146): går selv til angreb på monstre fra rivaliserende fraktioner og på dem, der er fjendtlige af natur,
   * og de går til angreb på vagten. En NPC bliver vagt ved at pege på en monstertype med dette mærke (NpcDef.guard).
   */
  guard?: boolean;
  /** Tunge angreb med varsel (6.149): feltet ses på jorden, før slaget falder, så man kan gå ud af det eller afbryde det. */
  heavy?: HeavyAttack[];
  /** Forstanden i kamp (6.151); uden den gælder fraktionens (se mindOf). */
  mind?: MonsterMind;
  /** Formularer for gruppen: helbredelse, styrke, værn og kontrol (6.151). */
  support?: SupportSpell[];
  /**
   * Knæk-bjælken (6.152): når spillerne har gjort så stor en andel (`share`) af fjendens fulde liv i skade, knækker
   * den og er blottet i `seconds` sekunder. Et afbrudt eller undgået tungt angreb tager også af bjælken.
   */
  poise?: { share: number; seconds: number };
  /** Neutral (6.146): angriber aldrig af sig selv, men slår igen, når den bliver angrebet. */
  neutral?: boolean;
  /** En øvelsesfægter ved en træner (6.177): bliver på sin plads, drejer langsomt, gør næsten ikke ondt og kan ikke falde. */
  sparring?: boolean;
}

/** Et varslet angreb: monstret står stille og sigter i `windup` sekunder, og så rammer det alle i feltet. */
export interface HeavyAttack {
  name: string;
  /** Feltets rækkevidde (m) fra monstret. */
  radius: number;
  /** Viftens bredde i grader, lige foran monstret; 360 = hele cirklen. */
  angle: number;
  /** En bane lige frem i stedet for en vifte: dens bredde i meter (`radius` er længden, og `angle` bruges ikke). */
  width?: number;
  /** Stormløb: monstret løber selv banen igennem, når slaget falder. Dyr tager tilløb, hvis målet står for tæt på. */
  charge?: boolean;
  /** Målet skal stå mindst så langt væk (m). */
  from?: number;
  /** Varslet i sekunder. Mindst 1, så langsomme forbindelser også kan nå at svare. */
  windup: number;
  /** Sekunder, før det samme angreb kan bruges igen. */
  cooldown: number;
  /** Skaden i forhold til et almindeligt slag. */
  damage: number;
  /** Bruges kun, når livet er på eller under denne andel (0-1). */
  below?: number;
  /** Status på dem, der bliver ramt. */
  status?: { id: string; duration: number };
  /** Bevægelsen (spillets angrebsnavne, se attackAnimation). */
  animation: string;
}

/** Så længe (sekunder) er et monster blottet, når dets tunge angreb rammer forbi eller bliver afbrudt. */
export const EXPOSED_SECONDS = 3;

/** Er punktet i det tunge angrebs felt? `at.rotY` er retningen, monstret sigter i. */
export function inHeavyArea(attack: Pick<HeavyAttack, "radius" | "angle" | "width">, at: { x: number; z: number; rotY: number }, p: { x: number; z: number }): boolean {
  const dx = p.x - at.x;
  const dz = p.z - at.z;
  const d = Math.hypot(dx, dz);
  if (attack.width) {
    const ahead = dx * Math.sin(at.rotY) + dz * Math.cos(at.rotY);
    const aside = dx * Math.cos(at.rotY) - dz * Math.sin(at.rotY);
    return ahead > -0.5 && ahead <= attack.radius && Math.abs(aside) <= attack.width / 2;
  }
  if (d > attack.radius) return false;
  // Helt inde i monstret er der ingen retning at regne på.
  if (attack.angle >= 360 || d < 0.5) return true;
  const off = Math.atan2(dx, dz) - at.rotY;
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= (attack.angle * Math.PI) / 360;
}

export interface MonsterPhase {
  /** Andel af livet (0-1), fasen begynder ved. */
  at: number;
  /** Råbes til zonen. */
  say?: string;
  /** Vækker sovende monstre af samme fraktion inden for så mange meter; de går i kamp mod bossens fjender. */
  wake?: number;
  /** Tilkalder midlertidige monstre (de taber intet og forsvinder, når bossen dør eller giver op). */
  summon?: { kind: MonsterKind; count: number };
  /** Opløses (usynlig, kan ikke rammes) til de tilkaldte er døde eller højst så mange sekunder, og samler sig et andet sted. */
  vanish?: number;
  /** Lægger en status på sig selv (fx "old_blood"), evt. i `selfSeconds` sekunder i stedet for statussens egen tid. */
  self?: string;
  selfSeconds?: number;
  /** Tåge om bossen: statussen `status` (der tikker) lægges hvert sekund på spillere inden for `radius` m med `value` skade pr. tik. */
  aura?: { radius: number; status: string; value: number };
}

export interface MonsterOnHit {
  status: string;
  chance: number;
  duration?: number;
  /** Skade pr. tik for statuser, der tikker (blødning, gift); uden den gør de ingen skade på en spiller. */
  value?: number;
}

/** Projektiler fra monstre. Databasen kender bolt, shadow, frost og holy; fire kommer fra klasserne. */
export type MonsterProjectile = "bolt" | "shadow" | "frost" | "fire" | "holy";

/** Hvordan en klasse angriber, når et menneskemonster er født som den. */
export const MONSTER_CLASS_ATTACK: Readonly<
  Record<CharacterModel, { attackRange: number; attackAnimation: string; projectile?: MonsterProjectile }>
> = {
  knight: { attackRange: 2.6, attackAnimation: "1H_Melee_Attack_Chop" },
  barbarian: { attackRange: 2.8, attackAnimation: "2H_Melee_Attack_Chop" },
  rogue: { attackRange: 16, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt" },
  mage: { attackRange: 18, attackAnimation: "Spellcast_Shoot", projectile: "fire" },
  priest: { attackRange: 18, attackAnimation: "Spellcast_Shoot", projectile: "holy" },
};

/** Monstret, som det er født: et menneskemonster får sin klasses angreb (ellers uændret). */
export function classedMonster(def: MonsterDef, cls: string | undefined): MonsterDef {
  const attack = cls && def.classes?.includes(cls as CharacterModel) ? MONSTER_CLASS_ATTACK[cls as CharacterModel] : null;
  if (!attack) return def;
  const out: MonsterDef = { ...def, attackRange: attack.attackRange, attackAnimation: attack.attackAnimation };
  if (attack.projectile) out.projectile = attack.projectile;
  else delete out.projectile;
  const support = CLASS_SUPPORT[cls!];
  if (support && !def.traits?.support) out.traits = { ...def.traits, support: [...support] };
  return out;
}

/**
 * Modelfilen for ét bestemt monster: et monster med flere udseender (`models`) får altid det samme ud fra sit id,
 * så alle klienter ser det samme. Hos mennesker afgør klassen, hvor ofte det er en mand (foePeople.ts),
 * og goblinerne har en model til hver klasse (goblinLooks.ts).
 * Ellers `model`, og ellers typen selv.
 */
export function monsterModelFor(def: MonsterDef, id: string, cls?: CharacterModel): string {
  if (isHumanFoe(def)) return foeModel(def, id, cls);
  if (isGoblin(def)) return goblinModel(def, id, cls);
  const list = def.models;
  if (list && list.length > 0) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return list[h % list.length]!;
  }
  return def.model ?? def.kind;
}

/** Chancen (pr. fødsel) for en sjælden variant, hvis monstret ikke angiver sin egen. */
export const RARE_SPAWN_CHANCE = 0.007;

/**
 * Monstrene, der er i brug nu. Udskiftes på stedet af setMonsters (applyContent),
 * og starter som startdataene, så tests og udvikling uden database har monstre.
 */
export const MONSTERS: Record<MonsterKind, MonsterDef> = {};
/** Sjælden variant → den almindelige fjende, den er en udgave af. */
const RARE_BASE: Record<MonsterKind, MonsterKind> = {};

/** Øvelsesfægteren hører til træneren og ikke til indholdet i databasen, så den er altid med. */
export const SPARRING_KIND: MonsterKind = "sparring_partner";
const SPARRING_PARTNER: MonsterDef = {
  kind: SPARRING_KIND, name: "Øvelsesfægter", faction: "fraktionslos", level: 10, maxHp: 4000, damage: [1, 1],
  attackRange: 2.8, attackInterval: 1.6, aggroRadius: 0, xp: 0, attackAnimation: "1H_Melee_Attack_Chop",
  models: ["human_male", "human_female"], classes: ["knight"], socialRadius: 0, roam: 0, traits: { neutral: true, sparring: true },
};

export function setMonsters(defs: readonly MonsterDef[]) {
  for (const key of Object.keys(MONSTERS)) delete MONSTERS[key];
  for (const key of Object.keys(RARE_BASE)) delete RARE_BASE[key];
  for (const def of defs) MONSTERS[def.kind] = def;
  // Uden for listerne over monstre (den er ikke en fjende, man kan møde), men til at slå op.
  Object.defineProperty(MONSTERS, SPARRING_KIND, { value: SPARRING_PARTNER, enumerable: false, configurable: true, writable: true });
  for (const def of defs) if (def.rareVariant) RARE_BASE[def.rareVariant] = def.kind;
}
setMonsters(DEFAULT_MONSTERS);

/** Tilføjer monstre uden at røre de eksisterende (spilmesterens). */
export function addMonsters(defs: readonly MonsterDef[]) {
  for (const def of defs) MONSTERS[def.kind] = def;
}

/** Den sjældne variant en almindelig fjende kan fødes som (hvis den har en). */
export const rareVariantOf = (kind: MonsterKind): MonsterKind | undefined => MONSTERS[kind]?.rareVariant;

/** Den almindelige fjende, en sjælden variant er en udgave af (ellers den selv): drab tæller for quests som dens slægtning. */
export const baseKind = (kind: MonsterKind): MonsterKind => RARE_BASE[kind] ?? kind;

export const isMonsterKind = (value: unknown): value is MonsterKind =>
  typeof value === "string" && Object.hasOwn(MONSTERS, value);

/** Nærkampsmonstre bruger våben; skytter og magikere kaster/skyder alligevel. */
export function isMeleeMonster(def: MonsterDef): boolean {
  return !def.projectile;
}

/** Hvor langt en skytte rækker, når den slår med hænderne eller en kniv, fordi nogen kom for tæt på. */
export const MONSTER_MELEE_RANGE = 2.6;

/** Monstre jager ikke længere væk hjemmefra end dette, før de giver op og går hjem. */
export const MONSTER_LEASH_RADIUS = 32;
/** Sekunder et dødt monster ligger, før det forsvinder. */
export const MONSTER_CORPSE_SECONDS = 8;
/** Sekunder fra et monster dør, til et nyt dukker op. */
export const MONSTER_RESPAWN_SECONDS = 30;

/** Id'er for monstre i state starter med dette, så de kan skelnes fra spillere. */
export const MONSTER_ID_PREFIX = "mob:";
export const isMonsterId = (id: string) => id.startsWith(MONSTER_ID_PREFIX);

/** Hvor lang tid man skal ligge død, før man kan genopstå (sekunder). */
export const RESPAWN_DELAY_SECONDS = 3;
/** Sekunder uden kamp, før livspoint regenereres hurtigt. */
export const OUT_OF_COMBAT_SECONDS = 6;

/** Et lig med bytte, ingen har samlet op, ligger så længe (sekunder). */
export const MONSTER_LOOT_CORPSE_SECONDS = 60;
/** Hvor tæt man skal stå på et lig for at samle byttet op (meter). */
export const LOOT_RANGE = 5;

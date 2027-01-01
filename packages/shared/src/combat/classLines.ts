import { CROSS_RANK, type LineId, type StyleOpening } from "./lines";
import type { AbilityDef, AbilityId } from "./abilities";

/**
 * Evnerne i de nye linjer for Ridder, Barbar, Magiker og Præst og deres krydsstile (6.187). De gamle vejes evner
 * (Skjold, Lys, Vildskab, Stenhud, Ild, Tidevand, Liv og Straf) står stadig i abilities.ts.
 *
 * `power` er på niveau 1 som alle andre steder. En stilart med en åbning er stærkere end klassens grundevne og
 * billigere, og hver linje har mindst ét mærke, som en makkers eller ens egne stilarter kan bygge videre på.
 */
type Parts = Omit<Partial<AbilityDef>, "id" | "name" | "description" | "level" | "line" | "cross">;

/** Et hug på nært hold med det, man har i hænderne. */
const strike = { kind: "damage", target: "enemy", range: 3.4, cooldown: 0, cost: 0, scaling: "weapon" } as const;
const swing = { kind: "damage", target: "area", range: 0, scaling: "weapon" } as const;
/** En angrebsformular på afstand. */
const bolt = { kind: "damage", target: "enemy", range: 24, scaling: "spell", animation: "Spellcast_Shoot" } as const;
const nova = { kind: "damage", target: "area", range: 0, scaling: "spell", animation: "Spellcast_Long" } as const;
/** Formularer til en selv, en makker og gruppen. */
const own = { kind: "buff", target: "self", range: 0, power: [0, 0], scaling: "none", animation: "Spellcast_Raise" } as const;
const friend = { kind: "buff", target: "ally", range: 24, power: [0, 0], scaling: "spell", threat: 0.5, animation: "Spellcast_Raise" } as const;
const group = { kind: "buff", target: "area", range: 0, radius: 30, power: [0, 0], scaling: "spell", threat: 0.5, animation: "Spellcast_Raise" } as const;

const CHOP = { animation: "1H_Melee_Attack_Chop" } as const;
const SLICE = { animation: "1H_Melee_Attack_Slice_Diagonal" } as const;
const FLAT = { animation: "1H_Melee_Attack_Slice_Horizontal" } as const;
const BIG = { animation: "2H_Melee_Attack_Chop" } as const;
const SPIN = { animation: "2H_Melee_Attack_Spin" } as const;

const mark = (m: Extract<StyleOpening, { kind: "mark" }>["mark"]): StyleOpening => ({ kind: "mark", mark: m });
const after = (id: AbilityId): StyleOpening => ({ kind: "chain", after: id });
const reaction: StyleOpening = { kind: "reaction" };
const mended: StyleOpening = { kind: "mended" };

const build = (parts: Parts) => ({ cooldown: 0, cost: 0, power: [0, 0], ...parts }) as Omit<AbilityDef, "id" | "name" | "description" | "level">;
const style = (line: LineId, level: number, id: AbilityId, name: string, description: string, parts: Parts): AbilityDef => ({ id, name, description, level, line, ...build(parts) });
const cross = (a: LineId, b: LineId, id: AbilityId, name: string, description: string, parts: Parts): AbilityDef => ({ id, name, description, level: CROSS_RANK, cross: [a, b], ...build(parts) });

export const CLASS_LINE_ABILITIES: readonly AbilityDef[] = [
  // --- Ridder: Enhånd ---
  style("sword", 4, "quick_cut", "Følgehug", "Klingen er allerede på vej tilbage. Følger op på Sværdhug.", { ...strike, ...SLICE, power: [14, 20], cost: 12, threat: 1.5, opening: [after("slash")], on: "slash" }),
  style("sword", 7, "parry_thrust", "Svarhug", "Et præcist svar, mens fjendens våben endnu er på vej forbi.", { ...strike, ...CHOP, power: [24, 31], cost: 10, threat: 1.5, opening: [reaction] }),
  style("sword", 10, "low_cut", "Lavt hug", "Et snit over knæet, der sænker målet. Følger op på Følgehug.", { ...strike, ...FLAT, power: [18, 24], cost: 12, threat: 1.5, opening: [after("quick_cut")], on: "slash", apply: [{ status: "slowed", to: "target", duration: 5 }] }),
  style("sword", 14, "feint", "Finte", "Du viser ét hug og giver et andet. Målet vakler og kommer ud af balance.", { ...strike, ...FLAT, power: [12, 16], cost: 15, cooldown: 12, threat: 1.5, stagger: true, apply: [{ status: "off_balance", to: "target" }] }),
  style("sword", 18, "duel_stance", "Duelstilling", "I 10 sekunder parerer du 20 % flere slag og slår 15 % hurtigere.", { ...own, cost: 20, cooldown: 45, apply: [{ status: "duel_stance", to: "self" }], animation: "Block" }),
  style("sword", 22, "heart_thrust", "Hjertestød", "Enden på kæden: et stød lige gennem åbningen. Følger op på Lavt hug.", { ...strike, ...CHOP, power: [30, 40], cost: 15, threat: 1.5, opening: [after("low_cut")], on: "slash" }),
  style("sword", 26, "whirl_edge", "Kredshug", "Klingen går hele vejen rundt og rammer alle omkring dig.", { ...swing, ...SPIN, radius: 5, power: [18, 24], cost: 28, cooldown: 10, threat: 1.5 }),
  style("sword", 30, "masters_cut", "Mesterhug", "Signaturevne: ét hug mod en fjende, der er ude af balance. Mere skal der ikke til.", { ...strike, ...CHOP, power: [52, 70], cost: 28, cooldown: 15, threat: 1.5, opening: [mark("daze")] }),

  // --- Ridder: Tohånd ---
  style("greatsword", 4, "heavy_swing", "Tungt hug", "Et langt sving med hele kroppen bag.", { ...strike, ...BIG, power: [16, 22], cost: 20, cooldown: 4 }),
  style("greatsword", 7, "backswing", "Bagsving", "Svinget kommer tilbage og rammer også dem, der står tæt på målet. Følger op på Tungt hug.", { ...strike, ...SPIN, radius: 3, power: [17, 23], cost: 12, opening: [after("heavy_swing")], on: "heavy_swing" }),
  style("greatsword", 10, "armor_breaker", "Panserbrud", "Knuser rustningen: målet tager 15 % mere skade i 15 sekunder.", { ...strike, ...BIG, power: [10, 14], cost: 18, cooldown: 10, apply: [{ status: "sundered", to: "target" }] }),
  style("greatsword", 14, "charge", "Stormløb", "Du løber målet ned og bedøver det et øjeblik.", { ...strike, ...BIG, range: 18, power: [16, 21], cost: 15, cooldown: 18, move: "leap", apply: [{ status: "stunned", to: "target", duration: 1 }] }),
  style("greatsword", 18, "great_arc", "Stort sving", "En bred bue, der rammer alle omkring dig.", { ...swing, ...SPIN, radius: 5.5, power: [20, 27], cost: 28, cooldown: 9 }),
  style("greatsword", 22, "crush", "Knusende hug", "Et hug ned over skulderen, hvor rustningen er svagest. Kun fra siden eller bagfra.", { ...strike, ...BIG, power: [28, 37], cost: 20, cooldown: 7, opening: [{ kind: "side" }] }),
  style("greatsword", 26, "shockwave", "Jordbølge", "Sværdet rammer jorden. Alle omkring dig vakler og sænkes.", { ...swing, ...BIG, radius: 7, power: [15, 20], cost: 28, cooldown: 18, stagger: true, apply: [{ status: "slowed", to: "target" }] }),
  style("greatsword", 30, "executioner", "Skarpretterens hug", "Signaturevne: dobbelt skade på mål under 35 % liv.", { ...strike, ...BIG, power: [36, 48], cost: 32, cooldown: 14, execute: { below: 0.35, factor: 2 } }),

  // --- Ridder: krydsstile ---
  cross("shield", "light", "mirror_light", "Genskær", "Det slag, du tog, bliver til lys, der heler den, der trænger.", { ...friend, kind: "heal", power: [50, 66], cost: 18, cooldown: 10, opening: [reaction] }),
  cross("shield", "sword", "shield_and_blade", "Skjold og klinge", "Klingen følger lige efter skjoldet, og fjenden glemmer alle andre end dig i 4 sekunder.", { ...strike, ...CHOP, power: [29, 38], cost: 18, cooldown: 8, threat: 3, taunt: 4, opening: [after("shield_bash")] }),
  cross("shield", "greatsword", "wall_breaker", "Murbrækker", "Et hug mod en fjende ude af balance, der kaster den ind i dem ved siden af og knuser deres rustning.", { ...strike, ...BIG, radius: 4, power: [25, 33], cost: 25, cooldown: 12, threat: 2, opening: [mark("daze")], apply: [{ status: "sundered", to: "target" }] }),
  cross("light", "sword", "shining_blade", "Lysende klinge", "Lyset fra din helbredelse sidder endnu i hånden. Halvdelen af skaden kommer tilbage til dig som liv.", { ...strike, ...SLICE, power: [36, 48], cost: 18, cooldown: 10, lifesteal: 0.5, opening: [mended] }),
  cross("light", "greatsword", "solstice_blow", "Solhverv", "Dommen falder en gang til, så lyset blænder alle omkring målet.", { ...strike, ...BIG, radius: 5, power: [36, 48], cost: 28, cooldown: 12, opening: [after("righteous_judgement")], apply: [{ status: "blinded", to: "target", duration: 4 }] }),
  cross("sword", "greatsword", "shifting_grip", "Skiftende greb", "Midt i kæden griber den anden hånd fat, og huget får hele vægten.", { ...strike, ...BIG, power: [34, 46], cost: 18, cooldown: 8, opening: [after("quick_cut")] }),

  // --- Barbar: Storøkse ---
  style("greataxe", 4, "wide_chop", "Kløvehug", "Øksen falder igen, hårdere. Følger op på Øksehug.", { ...strike, ...BIG, power: [13, 18], gain: 10, opening: [after("axe_chop")], on: "axe_chop" }),
  style("greataxe", 7, "skull_splitter", "Kranieknuser", "Et hug ned fra oven, der får målet til at vakle.", { ...strike, ...BIG, power: [26, 35], cost: 25, cooldown: 8, stagger: true, apply: [{ status: "off_balance", to: "target" }] }),
  style("greataxe", 10, "bone_breaker", "Knoglebrud", "Skaftet knækker våbenarmen: målet gør 20 % mindre skade. Følger op på Kranieknuser.", { ...strike, ...FLAT, power: [20, 27], cost: 15, opening: [after("skull_splitter")], on: "skull_splitter", apply: [{ status: "daunted", to: "target" }] }),
  style("greataxe", 14, "run_down", "Nedrendning", "Du springer ind med øksen løftet. Giver raseri.", { ...strike, ...BIG, range: 18, power: [16, 21], gain: 15, cooldown: 18, move: "leap" }),
  style("greataxe", 18, "great_cleave", "Øksens bue", "Et sving, der rammer alle omkring dig.", { ...swing, ...SPIN, radius: 5.5, power: [22, 30], cost: 35, cooldown: 8 }),
  style("greataxe", 22, "woodcutter", "Skovhuggerhug", "Tredje hug i samme hak. Følger op på Kløvehug.", { ...strike, ...BIG, power: [24, 32], cost: 10, opening: [after("wide_chop")], on: "axe_chop" }),
  style("greataxe", 26, "giant_fall", "Kæmpefald", "Den, der allerede vakler, rejser sig ikke igen.", { ...strike, ...BIG, power: [42, 56], cost: 35, cooldown: 12, opening: [mark("daze")] }),
  style("greataxe", 30, "world_splitter", "Verdenskløver", "Signaturevne: øksen går i jorden, og alle omkring målet bedøves i 1,5 sekund.", { ...strike, ...BIG, radius: 6, power: [48, 64], cost: 55, cooldown: 30, apply: [{ status: "stunned", to: "target", duration: 1.5 }] }),

  // --- Barbar: To økser ---
  style("twinaxe", 4, "double_chop", "Dobbelthug", "Højre og venstre i ét slag. Giver raseri.", { ...strike, ...SLICE, power: [13, 18], gain: 12, cooldown: 4 }),
  style("twinaxe", 7, "twist_cut", "Vridhug", "Du vrider øksen ud igen, så det bløder. Følger op på Dobbelthug.", { ...strike, ...FLAT, power: [13, 18], cost: 8, opening: [after("double_chop")], on: "double_chop", statusPower: [2, 3], apply: [{ status: "bleeding", to: "target" }] }),
  style("twinaxe", 10, "evade_cut", "Undvigehug", "Du er ikke, hvor slaget falder, men det er dine økser.", { ...strike, ...SLICE, power: [26, 34], cost: 10, opening: [reaction] }),
  style("twinaxe", 14, "axe_throw", "Øksekast", "Den lette økse flyver, sænker målet og giver raseri.", { ...strike, range: 18, power: [13, 18], gain: 10, cooldown: 12, apply: [{ status: "slowed", to: "target" }], animation: "1H_Ranged_Shoot", projectile: "knife" }),
  style("twinaxe", 18, "axe_dance", "Øksedans", "I 10 sekunder slår du 25 % hurtigere, og venstre hånd slår med hver gang.", { ...own, cost: 20, cooldown: 45, apply: [{ status: "axe_dance", to: "self" }] }),
  style("twinaxe", 22, "flurry", "Hugregn", "Så mange hug, at ingen kan tælle dem. Følger op på Vridhug.", { ...strike, ...SLICE, power: [27, 36], cost: 15, opening: [after("twist_cut")], on: "double_chop" }),
  style("twinaxe", 26, "whirlwind", "Hvirvelvind", "Du drejer rundt med en økse i hver hånd og rammer alle omkring dig.", { ...swing, ...SPIN, radius: 5, power: [24, 32], cost: 32, cooldown: 8 }),
  style("twinaxe", 30, "blood_harvest", "Blodhøst", "Signaturevne: høster et blødende mål, og 40 % af skaden heler dig.", { ...strike, ...FLAT, power: [44, 58], cost: 35, cooldown: 14, lifesteal: 0.4, opening: [mark("bleed")] }),

  // --- Barbar: krydsstile ---
  cross("wild", "stone", "stone_wrath", "Stenens vrede", "Når du har under halvdelen af dit liv, bliver smerten til et hug, og skaden heler dig.", { ...strike, ...BIG, power: [34, 46], cost: 18, cooldown: 12, lifesteal: 0.7, opening: [{ kind: "hurt", below: 0.5 }] }),
  cross("wild", "greataxe", "felling", "Fældning", "Et hug i det blødende hak. Gør 60 % mere skade på mål under 35 % liv.", { ...strike, ...BIG, power: [42, 56], cost: 32, cooldown: 11, execute: { below: 0.35, factor: 1.6 }, opening: [mark("bleed")] }),
  cross("wild", "twinaxe", "blood_rain", "Blodregn", "Lugten af blod gør dig vild: et dobbelt hug mod et blødende mål, der giver meget raseri.", { ...strike, ...SLICE, power: [18, 24], gain: 18, cooldown: 10, opening: [mark("bleed")] }),
  cross("stone", "greataxe", "landslide", "Jordskred", "Du tog imod slaget. Nu kommer fjeldsiden, og alle omkring dig vakler.", { ...swing, ...BIG, radius: 6, power: [22, 30], cost: 22, cooldown: 12, threat: 2, stagger: true, opening: [reaction] }),
  cross("stone", "twinaxe", "axe_wall", "Mur af økser", "Du slår igen og holder øksen på kryds foran dig: 25 % mindre skade i 8 sekunder.", { ...strike, ...SLICE, power: [28, 37], cost: 15, cooldown: 12, threat: 2, opening: [reaction], apply: [{ status: "axe_wall", to: "self" }] }),
  cross("greataxe", "twinaxe", "fetched_axe", "Hentet økse", "Du henter den økse, du lige kastede, med den anden i hånden.", { ...strike, ...BIG, range: 20, power: [36, 48], cost: 10, cooldown: 12, move: "leap", opening: [after("axe_throw")] }),

  // --- Magiker: Frost ---
  style("frost", 4, "ice_shard", "Isskår", "Et skår af is, der køler målet ned i 10 sekunder.", { ...bolt, projectile: "frost", power: [16, 21], cost: 13, cooldown: 4, apply: [{ status: "chilled", to: "target" }] }),
  style("frost", 7, "shatter", "Splintring", "Det, der er koldt nok, går i stykker. Kun mod et nedkølet mål.", { ...bolt, projectile: "frost", power: [31, 41], cost: 16, cooldown: 5, opening: [mark("frost")] }),
  style("frost", 10, "ice_armor", "Ispanser", "Is lægger sig om dig og optager skade i 15 sekunder.", { ...own, scaling: "spell", cost: 22, cooldown: 25, statusPower: [42, 55], apply: [{ status: "ice_armor", to: "self" }] }),
  style("frost", 14, "hail", "Hagl", "Hagl over målet og alle omkring det. Køler dem ned. Kræver casttid.", { ...bolt, projectile: "frost", animation: "Spellcast_Long", radius: 5, cast: 2, power: [32, 42], cost: 34, cooldown: 10, apply: [{ status: "chilled", to: "target" }] }),
  style("frost", 18, "frost_breath", "Frostånde", "Alle omkring dig skades, sænkes og køles ned.", { ...nova, radius: 8, power: [18, 24], cost: 28, cooldown: 14, apply: [{ status: "slowed", to: "target" }, { status: "chilled", to: "target" }] }),
  style("frost", 22, "ice_spear", "Isspyd", "Lansen var kun spidsen. Følger op på Frostlanse.", { ...bolt, projectile: "frost", cast: 1, power: [46, 60], cost: 22, opening: [after("frost_lance")], on: "frost_lance" }),
  style("frost", 26, "ice_prison", "Isfængsel", "Is om benene holder målet fast i 6 sekunder. Elitefjender køles kun ned.", { ...bolt, projectile: "frost", power: [16, 22], cost: 22, cooldown: 22, apply: [{ status: "chilled", to: "target" }, { status: "ice_prison", to: "target" }] }),
  style("frost", 30, "absolute_zero", "Det absolutte nul", "Signaturevne: alt omkring et nedkølet mål fryser til is i 2 sekunder. Kræver casttid.", { ...bolt, projectile: "frost", animation: "Spellcast_Long", range: 28, radius: 7, cast: 2.5, power: [68, 90], cost: 60, cooldown: 35, opening: [mark("frost")], apply: [{ status: "chilled", to: "target" }, { status: "frozen", to: "target", duration: 2 }] }),

  // --- Magiker: Arkan ---
  style("arcane", 4, "arcane_dart", "Arkan pil", "En pil af ren magi, der sætter en rune på målet i 10 sekunder.", { ...bolt, power: [9, 13], cost: 10, apply: [{ status: "runemark", to: "target" }] }),
  style("arcane", 7, "echo_bolt", "Ekko", "Runen gentager pilen, stærkere. Følger op på Arkan pil.", { ...bolt, power: [13, 17], cost: 12, opening: [after("arcane_dart")], on: "arcane_dart" }),
  style("arcane", 10, "mana_leech", "Manarov", "Du trækker kraften tilbage gennem runen og får mana. Kun mod et mål med en rune.", { ...bolt, power: [10, 14], cooldown: 18, refund: [7, 9], opening: [mark("rune")] }),
  style("arcane", 14, "silence_rune", "Tavshedsrune", "En rune over munden: målet er tavst i 4 sekunder.", { ...bolt, power: [16, 21], cost: 20, cooldown: 18, apply: [{ status: "silenced", to: "target", duration: 4 }, { status: "runemark", to: "target" }] }),
  style("arcane", 18, "arcane_wave", "Arkan bølge", "En bølge af magi, der skader alle omkring dig og sætter en rune på dem.", { ...nova, radius: 7, power: [22, 29], cost: 30, cooldown: 11, apply: [{ status: "runemark", to: "target" }] }),
  style("arcane", 22, "discharge", "Udladning", "Runen brister med alt det, den har samlet. Kun mod et mål med en rune.", { ...bolt, power: [28, 37], cost: 25, cooldown: 8, opening: [mark("rune")] }),
  style("arcane", 26, "arcane_surge", "Overflod", "Du får 15 % mere magisk kraft i 15 sekunder.", { ...own, cost: 25, cooldown: 60, apply: [{ status: "arcane_surge", to: "self" }] }),
  style("arcane", 30, "void_gate", "Tomrummets port", "Signaturevne: en port åbner sig over målet, skader alle omkring det og gør dem tavse i 3 sekunder. Kræver casttid.", { ...bolt, animation: "Spellcast_Long", range: 28, radius: 7, cast: 2.5, power: [66, 88], cost: 58, cooldown: 35, apply: [{ status: "silenced", to: "target", duration: 3 }, { status: "runemark", to: "target" }] }),

  // --- Magiker: krydsstile ---
  cross("fire", "tide", "warm_current", "Varm strøm", "Varmen fra en fjende, der brænder, løber med vandet ud til hele gruppen og heler den.", { ...group, kind: "heal", power: [26, 35], cost: 32, cooldown: 12, opening: [mark("fire")] }),
  cross("fire", "frost", "thaw", "Tøbrud", "Ilden gør isen til damp, der skolder og blænder alle omkring målet.", { ...bolt, projectile: "fire", radius: 5, power: [34, 46], cost: 28, cooldown: 12, opening: [mark("frost")], apply: [{ status: "blinded", to: "target", duration: 4 }] }),
  cross("fire", "arcane", "fire_rune", "Ildrune", "Runen går i brand og bliver ved med at brænde.", { ...bolt, projectile: "fire", power: [14, 18], cost: 27, cooldown: 10, opening: [mark("rune")], statusPower: [3, 4], apply: [{ status: "burning", to: "target" }] }),
  cross("tide", "frost", "ice_floe", "Isflage", "Kulden fra et nedkølet mål lægger sig som et skjold om hele gruppen.", { ...group, statusPower: [34, 45], cost: 30, cooldown: 18, opening: [mark("frost")], apply: [{ status: "barrier", to: "group" }] }),
  cross("tide", "arcane", "wellspring", "Kildespring", "Runen på fjenden åbner en kilde, der giver hele gruppen mana eller energi.", { ...group, restore: [10, 14], cost: 0, cooldown: 30, opening: [mark("rune")] }),
  cross("frost", "arcane", "crystal", "Krystal", "Kulde og rune bliver til krystal, og krystal kan kun gøre én ting. Kræver begge mærker på målet.", { ...bolt, projectile: "frost", power: [32, 42], cost: 28, cooldown: 12, opening: [mark("frost"), mark("rune")] }),

  // --- Præst: Værn ---
  style("ward", 4, "ward_word", "Værneord", "Ét ord, og et let skjold står om en makker i 12 sekunder.", { ...friend, statusPower: [25, 33], cost: 18, cooldown: 5, apply: [{ status: "warded", to: "target" }] }),
  style("ward", 7, "ward_glow", "Værnets glød", "Ordet klinger endnu og heler. Følger op på Værneord.", { ...friend, kind: "heal", power: [30, 40], cost: 18, opening: [{ kind: "after", ability: "ward_word" }], on: "ward_word" }),
  style("ward", 10, "thorn_prayer", "Tornebøn", "En krans af torne om en makker i 20 sekunder: den, der slår, tager selv skade.", { ...friend, statusPower: [6, 8], cost: 22, cooldown: 15, apply: [{ status: "thorn_prayer", to: "target" }] }),
  style("ward", 14, "sanctuary", "Fristed", "Du og din gruppe tager 15 % mindre skade i 12 sekunder.", { ...group, scaling: "none", cost: 35, cooldown: 40, apply: [{ status: "sanctuary", to: "group" }] }),
  style("ward", 18, "ward_ring", "Værnekreds", "Et værneord til hele gruppen på én gang.", { ...group, statusPower: [28, 37], cost: 42, cooldown: 22, apply: [{ status: "warded", to: "group" }] }),
  style("ward", 22, "last_prayer", "Nødbøn", "En stor helbredelse uden casttid til den, der har under 40 % liv.", { ...friend, kind: "heal", power: [68, 90], cost: 28, cooldown: 15, opening: [{ kind: "wounded", below: 0.4 }] }),
  style("ward", 26, "light_wall", "Lysmur", "Renser en makker for skadelige virkninger, og makkeren tager 30 % mindre skade i 8 sekunder.", { ...friend, scaling: "none", cost: 25, cooldown: 28, cleanse: true, apply: [{ status: "light_wall", to: "target" }] }),
  style("ward", 30, "unbroken", "Den ubrudte kreds", "Signaturevne: et stort skjold om hele gruppen i 15 sekunder.", { ...group, statusPower: [75, 100], cost: 60, cooldown: 90, apply: [{ status: "unbroken", to: "group" }] }),

  // --- Præst: Stav ---
  style("staff", 4, "staff_strike", "Stavslag", "Et slag med staven. Det er ikke kun til at støtte sig til.", { ...strike, ...CHOP, power: [9, 12], cost: 10 }),
  style("staff", 7, "sweep", "Fejeslag", "Stavens anden ende fejer benene væk og sænker målet. Følger op på Stavslag.", { ...strike, ...FLAT, power: [11, 15], cost: 11, opening: [after("staff_strike")], on: "staff_strike", apply: [{ status: "slowed", to: "target" }] }),
  style("staff", 10, "staff_answer", "Modslag", "Du griber slaget med staven og giver det igen.", { ...strike, ...CHOP, power: [24, 32], cost: 10, opening: [reaction] }),
  style("staff", 14, "blessed_staff", "Velsignet stav", "I 15 sekunder slår du 15 % hårdere og 20 % hurtigere med staven.", { ...own, cost: 20, cooldown: 40, apply: [{ status: "blessed_staff", to: "self" }] }),
  style("staff", 18, "pivot", "Drejeslag", "Staven går rundt om dig og rammer alle, der står tæt på.", { ...swing, ...SPIN, radius: 5, power: [20, 26], cost: 22, cooldown: 8 }),
  style("staff", 22, "hammer_fall", "Hammerfald", "Staven falder som en klokkeknebel, og målet vakler. Følger op på Fejeslag.", { ...strike, ...CHOP, power: [21, 28], cost: 15, stagger: true, opening: [after("sweep")], on: "staff_strike", apply: [{ status: "off_balance", to: "target" }] }),
  style("staff", 26, "pilgrims_step", "Pilgrimsskridt", "Ét langt skridt ind foran målet. Slaget bedøver det et øjeblik.", { ...strike, ...CHOP, range: 18, power: [24, 32], cost: 16, cooldown: 18, move: "leap", apply: [{ status: "stunned", to: "target", duration: 1 }] }),
  style("staff", 30, "bell_tower", "Klokketårnet", "Signaturevne: et slag mod en fjende ude af balance, der kan høres i hele dalen og rammer alle omkring den.", { ...strike, ...CHOP, radius: 5, power: [46, 60], cost: 30, cooldown: 16, opening: [mark("daze")] }),

  // --- Præst: krydsstile ---
  cross("life", "verdict", "twin_grace", "Dobbelt nåde", "Den hånd, der lige har helet, dømmer. 60 % af skaden heler dig selv.", { ...bolt, projectile: "holy", power: [30, 40], cost: 24, cooldown: 10, lifesteal: 0.6, opening: [mended] }),
  cross("life", "ward", "life_shield", "Livets skjold", "Heler en makker, der har under det halve, og lægger et værn om den sårede i samme øjeblik.", { ...friend, kind: "heal", power: [42, 56], statusPower: [28, 37], cost: 34, cooldown: 14, opening: [{ kind: "wounded", below: 0.5 }], apply: [{ status: "warded", to: "target" }] }),
  cross("life", "staff", "wanderers_mercy", "Vandrerens nåde", "Kraften fra det slag, du parerede, heler en makker og halvt så meget dig selv.", { ...friend, kind: "heal", power: [48, 64], cost: 18, cooldown: 8, selfHeal: 0.5, opening: [reaction] }),
  cross("ward", "verdict", "retaliation", "Gengældelse", "Værneordet vender sig udad og rammer alle omkring målet.", { ...bolt, projectile: "holy", radius: 5, power: [32, 43], cost: 28, cooldown: 12, opening: [{ kind: "after", ability: "ward_word" }], apply: [{ status: "lit", to: "target" }] }),
  cross("ward", "staff", "staff_guard", "Stavens værn", "Du planter staven foran dig. Hele gruppen får et værn.", { ...group, statusPower: [26, 35], cost: 22, cooldown: 14, opening: [reaction], apply: [{ status: "warded", to: "group" }] }),
  cross("verdict", "staff", "bell_strike", "Klokkeslag", "Et slag mod en fjende, lyset har mærket. Den og alle omkring den vakler.", { ...strike, ...CHOP, radius: 4, power: [32, 43], cost: 18, cooldown: 10, stagger: true, opening: [mark("light")] }),
];

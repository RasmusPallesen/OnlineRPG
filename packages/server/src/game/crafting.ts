import {
  SILVER,
  ANVIL, ANVIL_RANGE, BENCH, CRAFTS, CRAFT_GRIPS, FORMULA_MODS, GATHER_SECONDS, HERB_REST_MS, INVENTORY_PROBLEM_TEXT, ITEMS, MATERIALS, MATERIAL_IDS, METAL, METAL_KNOWN, MINE_ACTS, ORE_LEVEL, QUALITY_NAMES,
  ROUTINE_MAX, ROUTINE_SECONDS, RUNE_WHATS, RUNE_WHENS, SALVAGE, SMITH_ACTS, SMITH_AHEAD, SMITH_MOODS, TABLE_RANGE, TREE_REST_MS, VEIN_REST_MS, addMaterial, baseInfo, benchCost, benchDone, benchExecution, benchKey, benchQuality,
  benchRecipe, benchStep, benchTask, benchTitle, canRoutine, cleanMadeName, craftLevel, craftRank, craftXp, directionTo, discover, effectOf, emptyCraft, formulaSlots, gripLevel, gripPractice, harvest, isBenchCraft, isFormulaMod,
  isMaterialId, isMetal, isMineAct, isRareId, isRuneWhat, isRuneWhen, isSmithAct, itemTitle, knownAbilities, knownPath, learn, materialText, metalNote, mineDone, mineStep, missingMaterial, moodNote, nearestVein, novelty, oreNeeds,
  pathCost, pathNote, placeNote, plantCraft, plantInReach, practise, recipeKey, rememberVein, rockInReach, roofSign, routineQuality, runeText, smithCost, smithDone, smithExecution, smithName, smithRecipe, smithResult, smithStep, smithTask,
  spendMaterials, spiceNote, startBench, startMining, startSmithing, tastes, tonicActive, validBase, workshopAt, workshopOf, ABILITIES,
  type BenchBase, type BenchCraft, type BenchHelp, type BenchRecipe, type BenchWork, type BrewState, type CookState, type CraftAction, type CraftId, type CraftProgress, type FormulaMod, type Gem, type ItemStack, type Lesson, type Made,
  type MadeQuality, type MaterialId, type Metal, type MineWork, type MonsterDef, type Plant, type Pouch, type RareId, type Rock, type Rune, type RunePower, type RuneState, type SmithRecipe, type SmithWork, type Stuff, type WorkEvent,
  type WorkSnapshot, type ZoneId,
} from "@onlinerpg/shared";
import type { PlayerEntity } from "./PlayerEntity";

/** Det, fagene skal bruge fra zonen. */
interface Host {
  readonly zone: ZoneId;
  readonly time: number;
  /** Verdenens hemmelige tal (alkymien og krydderierne). */
  readonly secret: number;
  night(): boolean;
  /** Er der et tændt lejrbål, man kan lave mad ved? */
  fireNear(player: PlayerEntity): boolean;
  /** De andre spillere inden for `range` meter. */
  near(player: PlayerEntity, range: number): PlayerEntity[];
  /** Noget er lavet (til quests): faget, opskriften, sværheden og kvaliteten. */
  crafted(player: PlayerEntity, craft: CraftId, recipe: string, task: number, quality: number): void;
  player(id: string): PlayerEntity | undefined;
  notice(id: string, text: string): void;
  /** En linje i chatten under færdigheder. */
  tell(id: string, text: string): void;
  inventory(id: string): void;
  skills(id: string): void;
  work(id: string, work: WorkSnapshot | null): void;
  workEvent(event: WorkEvent): void;
}

interface Base {
  /** Hvor arbejdet foregår, og hvor langt væk man må gå. */
  at: { x: number; z: number };
  range: number;
  log: string[];
  /** Ingen greb før dette tidspunkt. */
  readyAt: number;
  touchedAt: number;
}
type Mine = Base & { kind: "mine"; rock: Rock; work: MineWork; sign: string; known: boolean };
type Smith = Base & { kind: "smith"; recipe: SmithRecipe; metal: Metal; rare: RareId | null; work: SmithWork };
/** Det, rutinen gør igen og igen: hvad det koster, og hvad der kommer ud af det. */
interface Job {
  craft: CraftId;
  title: string;
  recipe: string;
  key: string;
  task: number;
  cost: Pouch;
  item?: string;
  give(player: PlayerEntity, q: MadeQuality): void;
}
type Routine = Base & { kind: "routine"; job: Job; of: number; done: number; xp: number };
type Bench = Base & {
  kind: "bench"; recipe: BenchRecipe; base: BenchBase | null; rare: RareId | null; work: BenchWork;
  /** Det, der bliver arbejdet på: genstanden i tasken eller evnen. */
  stack: ItemStack | null;
  rune: Pick<Rune, "when" | "what" | "power"> | null;
  formula: { ability: string; mod: FormulaMod } | null;
  again: CraftAction;
};
type Gather = Base & { kind: "gather"; plant: Plant };
type Work = Mine | Smith | Routine | Bench | Gather;

/** Mindst så lang tid (s) mellem to greb og mellem to bank på en klippe. */
const GRIP_SECONDS = 1.5;
const KNOCK_SECONDS = 1.2;
/** Så længe (s) venter et arbejde på næste greb, før det lægges væk. */
const IDLE_SECONDS = 180;
/** Man arbejder ikke, mens nogen slår på en. */
const COMBAT_SECONDS = 4;

/** Alle fagene i ét rum (6.161 og 6.163). Reglerne står i shared/crafting; her holdes styr på, hvem der er i gang med hvad. */
export class Crafting {
  private readonly works = new Map<string, Work>();
  private readonly knocked = new Map<string, number>();
  /** Det mesterværk, spilleren sidst lavede og endnu må navngive. */
  private readonly unnamed = new Map<string, { item: string; metal?: Stuff }>();

  constructor(
    private readonly host: Host,
    private readonly random: () => number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Er spilleren i gang med et arbejde? */
  busy(id: string): boolean {
    return this.works.has(id);
  }

  action(id: string, payload: unknown) {
    const player = this.host.player(id);
    if (!player || player.transferring) return;
    const problem = this.apply(player, (payload ?? {}) as Partial<Record<string, unknown>> & { op?: CraftAction["op"] });
    if (problem) this.host.notice(id, problem);
  }

  private apply(player: PlayerEntity, a: Partial<Record<string, unknown>> & { op?: CraftAction["op"] }): string | null {
    if (a.op === "stop") {
      this.leave(player.id);
      return null;
    }
    if (a.op === "name") return this.name(player, a.name);
    if (player.state.dead) return "Du er død.";
    if (this.host.zone !== "valley") return "Fagene kan kun øves i Dalen indtil videre.";
    switch (a.op) {
      case "knock":
        return this.knock(player);
      case "mine":
        return isMineAct(a.act) ? this.mine(player, a.act) : null;
      case "smith":
        return isSmithAct(a.act) ? this.smith(player, a.act) : null;
      case "forge": {
        const recipe = smithRecipe(a.recipe);
        if (!recipe || !isMetal(a.metal)) return null;
        return this.forge(player, recipe, a.metal, isRareId(a.rare) ? a.rare : null);
      }
      case "routine":
        return this.routine(player, a);
      case "begin":
        return isBenchCraft(a.craft) ? this.begin(player, a.craft, a) : null;
      case "act":
        return typeof a.act === "string" ? this.act(player, a.act, Array.isArray(a.aim) ? a.aim.slice(0, 2).map((v) => (Number.isInteger(v) ? (v as number) : -1)) : []) : null;
      case "gather":
        return this.gather(player);
      case "forget": {
        const { formulas } = player.skills;
        if (typeof a.ability !== "string" || !formulas || !Object.hasOwn(formulas, a.ability)) return null;
        delete formulas[a.ability];
        this.host.skills(player.id);
        return null;
      }
      case "salvage":
        return this.salvage(player, a.i);
      case "buy":
        return this.buy(player, a.material, a.n);
      default:
        return null;
    }
  }

  private craft(player: PlayerEntity, id: CraftId): CraftProgress {
    const crafts = (player.skills.crafts ??= {});
    return (crafts[id] ??= emptyCraft());
  }

  /** Kan man begynde på noget nyt? */
  private idle(player: PlayerEntity): string | null {
    if (this.host.time - player.lastCombatAt < COMBAT_SECONDS) return "Du kan ikke arbejde midt i en kamp.";
    return this.works.has(player.id) ? "Gør det færdigt, du er i gang med, først." : null;
  }

  private base(at: { x: number; z: number }, range: number, line: string): Base {
    return { at, range, log: [line], readyAt: this.host.time + 0.5, touchedAt: this.host.time };
  }

  // --- Minedrift ---

  private open(p: CraftProgress, r: Rock): boolean {
    return (p.veins[r.key]?.until ?? 0) <= this.now();
  }

  private knock(player: PlayerEntity): string | null {
    const busy = this.idle(player);
    if (busy) return busy;
    if (this.host.time - (this.knocked.get(player.id) ?? -Infinity) < KNOCK_SECONDS) return null;
    const at = player.body.state;
    const rock = rockInReach(at, 0.6);
    if (!rock) return "Du skal stå ved en klippe.";
    this.knocked.set(player.id, this.host.time);
    const p = this.craft(player, "mining");
    const { ore } = rock;
    if (ore && this.open(p, rock)) {
      this.host.workEvent({ s: player.id, a: "knock", clear: 1 });
      if (craftLevel(p.xp) < oreNeeds(ore)) return `Klangen er klar som en klokke, men ${MATERIALS[ore].name.toLocaleLowerCase("da")} kræver minedrift ${oreNeeds(ore)}.`;
      const work = startMining({ ...rock, ore }, this.random);
      this.works.set(player.id, {
        kind: "mine", rock, work, known: !!p.veins[rock.key], sign: roofSign(work, p, this.random),
        ...this.base(rock, rock.scale + 4.5, `Klangen er klar. Her løber en åre med ${MATERIALS[ore].name.toLocaleLowerCase("da")}.`),
      });
      this.send(player);
      return null;
    }
    const near = nearestVein(at, (r) => this.open(p, r));
    const clear = near ? Math.max(0.1, 0.8 - near.distance / 80) : 0;
    this.host.workEvent({ s: player.id, a: "knock", clear });
    this.levelGrip(player, p, "mining", "listen", 0.3);
    this.host.skills(player.id);
    const empty = ore ? "Åren her er tømt for denne gang. " : "";
    if (!near) return `${empty}Et dødt bump. Der er ingen årer i nærheden.`;
    const how = near.distance < 18 ? "En lys tone svarer tæt på" : near.distance < 38 ? "Der er en svag klang" : "Du aner en fjern tone";
    return `${empty}${how} mod ${directionTo(at, near.rock)}.`;
  }

  private mine(player: PlayerEntity, act: keyof typeof MINE_ACTS): string | null {
    const w = this.works.get(player.id);
    if (w?.kind !== "mine") return "Bank på en klippe først.";
    if (!this.ready(w)) return null;
    const p = this.craft(player, "mining");
    if (act === "listen" && w.work.heard) return "Du har allerede lyttet til det lag.";
    w.log.push(mineStep(w.work, act, p, this.random));
    w.sign = roofSign(w.work, p, this.random);
    this.levelGrip(player, p, "mining", MINE_ACTS[act].grip, Math.min(1, novelty(p.done[`${w.work.ore}:${w.work.layer + 1}`] ?? 0)));
    this.host.workEvent({ s: player.id, a: w.work.collapsed ? "collapse" : act });
    if (mineDone(w.work)) this.finishMine(player, w);
    else this.send(player);
    return null;
  }

  private finishMine(player: PlayerEntity, w: Mine) {
    const p = this.craft(player, "mining");
    const { ore, layer, haul, collapsed } = w.work;
    let xp = 0;
    let level: number | null = null;
    const count = (l: Lesson) => {
      xp += l.xp;
      level = l.level ?? level;
    };
    const task = ORE_LEVEL[ore] ?? 1;
    if (layer > 0) {
      if (!w.known) count(learn(p, `vein:${ore}`, task, 1, 0.35));
      for (let i = 1; i <= layer; i++) count(learn(p, `${ore}:${i}`, task + i - 1, collapsed ? 0.6 : 1.1, 0.16));
      rememberVein(p, w.rock.key, ore, this.now() + VEIN_REST_MS);
    }
    for (const id of MATERIAL_IDS) if (haul[id]) addMaterial(player.inventory.pouch, id, haul[id]!);
    this.works.delete(player.id);
    const got = materialText(haul);
    this.host.tell(player.id, got ? `Du kommer ud med ${got}.` : "Du kommer tomhændet ud.");
    this.levelUp(player, "mining", level);
    this.host.inventory(player.id);
    this.host.skills(player.id);
    this.host.work(player.id, { ...this.snapshot(player, w), result: { ok: !collapsed, xp, haul: { ...haul } } });
  }

  // --- Smedning ---

  private atAnvil(player: PlayerEntity, slack = 0): boolean {
    const { x, z } = player.body.state;
    return Math.hypot(x - ANVIL.x, z - ANVIL.z) <= ANVIL_RANGE + slack;
  }

  /** Er man et sted, hvor faget kan øves? Mad kan også laves ved et lejrbål. */
  private placeFor(player: PlayerEntity, craft: CraftId): { at: { x: number; z: number }; range: number } | string {
    const shop = workshopOf(craft)!;
    const { x, z } = player.body.state;
    if (Math.hypot(x - shop.x, z - shop.z) <= shop.range + 1) return { at: shop, range: shop.range + 2 };
    if (craft === "cooking" && this.host.fireNear(player)) return { at: { x, z }, range: 5 };
    return craft === "cooking" ? "Du skal stå ved kroens ildsted eller et lejrbål, der brænder." : `Du skal stå ved ${shop.name}.`;
  }

  private canForge(player: PlayerEntity, p: CraftProgress, recipe: SmithRecipe, metal: Metal): string | null {
    const busy = this.idle(player);
    if (busy) return busy;
    if (!this.atAnvil(player, 1)) return "Du skal stå ved ambolten hos Brand.";
    const task = smithTask(recipe, metal);
    if (task > craftLevel(p.xp) + SMITH_AHEAD) return `Det kræver smedning ${task - SMITH_AHEAD}.`;
    return this.lacks(player, smithCost(recipe, metal));
  }

  private lacks(player: PlayerEntity, cost: Pouch): string | null {
    const missing = missingMaterial(player.inventory.pouch, cost);
    return missing ? `Du mangler ${MATERIALS[missing].name.toLocaleLowerCase("da")}.` : null;
  }

  private forge(player: PlayerEntity, recipe: SmithRecipe, metal: Metal, rare: RareId | null): string | null {
    const p = this.craft(player, "smithing");
    const cost: Pouch = { ...smithCost(recipe, metal), ...(rare ? { [rare]: 1 } : {}) };
    const problem = this.canForge(player, p, recipe, metal) ?? this.lacks(player, cost) ?? this.bagFull(player);
    if (problem) return problem;
    spendMaterials(player.inventory.pouch, cost);
    const work = startSmithing(p, recipe, metal, this.random);
    this.works.set(player.id, { kind: "smith", recipe, metal, rare, work, ...this.base(ANVIL, ANVIL_RANGE + 2, SMITH_MOODS[work.mood].sign) });
    this.host.inventory(player.id);
    this.host.workEvent({ s: player.id, a: "heat" });
    this.send(player);
    return null;
  }

  private bagFull(player: PlayerEntity): string | null {
    return player.inventory.bag.includes(null) ? null : INVENTORY_PROBLEM_TEXT.full;
  }

  private smith(player: PlayerEntity, act: keyof typeof SMITH_ACTS): string | null {
    const w = this.works.get(player.id);
    if (w?.kind !== "smith") return "Vælg først, hvad du vil smede.";
    if (!this.ready(w)) return null;
    const full = this.bagFull(player);
    if (full) return full;
    if (act === "oil" && !w.work.quenched) {
      if (missingMaterial(player.inventory.pouch, { oil: 1 })) return "Du har ingen hærdeolie. Brand sælger den.";
      spendMaterials(player.inventory.pouch, { oil: 1 });
      this.host.inventory(player.id);
    }
    const p = this.craft(player, "smithing");
    w.log.push(smithStep(w.work, act, p, this.random));
    if (smithTask(w.recipe, w.metal) > craftLevel(p.xp) - 10) this.levelGrip(player, p, "smithing", SMITH_ACTS[act].grip, Math.min(1, novelty(p.done[recipeKey(w.recipe.id, w.metal)] ?? 0)));
    this.host.workEvent({ s: player.id, a: w.work.cracked ? "crack" : act });
    if (smithDone(w.work)) this.finishSmith(player, w);
    else this.send(player);
    return null;
  }

  private finishSmith(player: PlayerEntity, w: Smith) {
    const p = this.craft(player, "smithing");
    const { recipe, metal, work } = w;
    const key = recipeKey(recipe.id, metal);
    const quality = smithResult(work);
    const lesson = learn(p, key, smithTask(recipe, metal), smithExecution(work));
    this.works.delete(player.id);
    const name = `${smithName(recipe)} af ${METAL[metal].name}`;
    let made: Made | undefined;
    if (quality === null) {
      this.refund(player, smithCost(recipe, metal), w.rare);
      w.log.push(work.cracked ? "Emnet er ødelagt. Du redder det halve metal." : "Det blev aldrig formet færdigt. Du redder det halve metal.");
      this.host.tell(player.id, `${name} mislykkedes, men du lærte af det.`);
    } else {
      made = { q: quality, by: player.state.name, metal, ...(w.rare ? { rare: w.rare } : {}) };
      player.inventory.put({ id: recipe.item, n: 1, made });
      p.best[key] = Math.max(p.best[key] ?? 0, quality) as Made["q"];
      if (quality === 3) this.unnamed.set(player.id, { item: recipe.item, metal });
      this.host.crafted(player, "smithing", recipe.id, smithTask(recipe, metal), quality);
      this.host.tell(player.id, `Du har smedet: ${name} (${QUALITY_NAMES[quality].toLocaleLowerCase("da")}).`);
      if (quality >= 1 && discover(p, moodNote(work.mood))) this.host.tell(player.id, `Ny opdagelse i værkbogen. ${SMITH_MOODS[work.mood].lesson}`);
    }
    const inMetal = Object.entries(p.done).reduce((n, [k, v]) => n + (k.endsWith(`:${metal}`) ? v : 0), 0);
    if (inMetal >= METAL_KNOWN && discover(p, metalNote(metal))) this.host.tell(player.id, `Ny opdagelse i værkbogen: du kan nu se på gløden, hvornår ${METAL[metal].name} er villigt.`);
    this.levelUp(player, "smithing", lesson.level);
    this.host.inventory(player.id);
    this.host.skills(player.id);
    this.host.work(player.id, {
      ...this.snapshot(player, w),
      result: { ok: quality !== null, xp: lesson.xp, ...(quality !== null ? { item: recipe.item, made, quality, nameable: quality === 3 } : {}) },
    });
  }

  /** Halvdelen kommer igen, bortset fra det, der er brændt. Et sjældent grundstof går aldrig tabt. */
  private refund(player: PlayerEntity, cost: Pouch, rare: RareId | null) {
    for (const id of MATERIAL_IDS) {
      const back = id === "coal" ? 0 : Math.floor((cost[id] ?? 0) / 2);
      if (back > 0) addMaterial(player.inventory.pouch, id, back);
    }
    if (rare) addMaterial(player.inventory.pouch, rare, 1);
  }

  // --- Rutinen ---

  private smithJob(recipe: SmithRecipe, metal: Metal): Job {
    return {
      craft: "smithing", title: `${smithName(recipe)} af ${METAL[metal].name}`, recipe: recipe.id, key: recipeKey(recipe.id, metal), task: smithTask(recipe, metal), cost: smithCost(recipe, metal), item: recipe.item,
      give: (player, q) => player.inventory.put({ id: recipe.item, n: 1, made: { q, by: player.state.name, metal } }),
    };
  }

  private benchJob(p: CraftProgress, craft: BenchCraft, id: unknown, base: unknown): Job | null {
    if (craft === "alchemy") {
      const effect = effectOf(id);
      const path = effect && knownPath(p, effect.id);
      if (!effect || !path) return null;
      return {
        craft, title: effect.name, recipe: effect.id, key: effect.id, task: effect.level, cost: pathCost(path), item: effect.item,
        give: (player, q) => this.give(player, effect, effect.count, q),
      };
    }
    const recipe = benchRecipe(craft, id);
    const stuff = recipe && validBase(recipe, base);
    if (!recipe || recipe.target || stuff === undefined) return null;
    return {
      craft, title: benchTitle(recipe, stuff), recipe: recipe.id, key: benchKey(recipe.id, stuff), task: benchTask(recipe, stuff), cost: benchCost(recipe, stuff), item: recipe.item,
      give: (player, q) => this.give(player, recipe, recipe.count, q, stuff as Stuff | null),
    };
  }

  private routine(player: PlayerEntity, a: Partial<Record<string, unknown>>): string | null {
    const recipe = a.craft === "smithing" ? smithRecipe(a.recipe) : undefined;
    const craft = a.craft === "smithing" || isBenchCraft(a.craft) ? a.craft : null;
    if (!craft) return null;
    const p = this.craft(player, craft);
    const job = craft === "smithing" ? (recipe && isMetal(a.base) ? this.smithJob(recipe, a.base) : null) : this.benchJob(p, craft, a.recipe, a.base);
    if (!job) return null;
    if (!canRoutine(p, job.key)) return "Det har du ikke gjort nok gange til at gøre det på rutinen.";
    const place = this.placeFor(player, craft);
    const problem = this.idle(player) ?? (typeof place === "string" ? place : null) ?? this.lacks(player, job.cost) ?? this.bagFull(player);
    if (problem || typeof place === "string") return problem;
    const of = Number.isInteger(a.n) ? Math.min(Math.max(a.n as number, 1), ROUTINE_MAX) : 1;
    const w: Routine = { kind: "routine", job, of, done: 0, xp: 0, ...this.base(place.at, place.range, "Hænderne kender arbejdet.") };
    w.readyAt = this.host.time + ROUTINE_SECONDS;
    this.works.set(player.id, w);
    this.send(player);
    return null;
  }

  private routineStep(player: PlayerEntity, w: Routine) {
    const { job } = w;
    const p = this.craft(player, job.craft);
    const quality = routineQuality(p, job.key);
    const stop = missingMaterial(player.inventory.pouch, job.cost) ? "Der er ikke mere at arbejde med." : this.bagFull(player);
    if (!stop) {
      spendMaterials(player.inventory.pouch, job.cost);
      job.give(player, quality);
      const lesson = learn(p, job.key, job.task, 1, 0.1);
      w.xp += lesson.xp;
      this.levelUp(player, job.craft, lesson.level);
      this.host.crafted(player, job.craft, job.recipe, job.task, quality);
      w.done++;
      w.readyAt = this.host.time + ROUTINE_SECONDS;
      w.touchedAt = this.host.time;
      this.host.workEvent(job.craft === "smithing" ? { s: player.id, a: "hard" } : { s: player.id, a: "bench", craft: job.craft });
      this.host.inventory(player.id);
    } else w.log.push(stop);
    if (stop || w.done >= w.of) {
      this.works.delete(player.id);
      this.host.skills(player.id);
      this.host.work(player.id, { ...this.snapshot(player, w), result: { ok: w.done > 0, xp: w.xp, quality, ...(job.item ? { item: job.item } : {}) } });
    } else this.send(player);
  }

  // --- Arbejdsbordene ---

  /** Lægger det, der kom ud af arbejdet, i tasken eller pungen. Returnerer genstanden. */
  private give(player: PlayerEntity, what: { item?: string; material?: MaterialId }, count: number, q: MadeQuality, stuff?: Stuff | null, rare?: RareId | null): { made?: Made; n: number } {
    if (what.material) {
      addMaterial(player.inventory.pouch, what.material, count + q);
      return { n: count + q };
    }
    const def = ITEMS[what.item!]!;
    // Brænde og tasker er ens, uanset hvem der har lavet dem; brænde bliver der bare mere af.
    if (!def.crafted || def.kind === "bag") {
      const n = def.kind === "bag" ? 1 : count + q;
      player.inventory.add(def.id, n);
      return { n };
    }
    const made: Made = { q, by: player.state.name, ...(stuff ? { metal: stuff } : {}), ...(rare ? { rare } : {}) };
    player.inventory.put({ id: def.id, n: count, made });
    return { made, n: count };
  }

  private help(p: CraftProgress): BenchHelp {
    return { p, random: this.random, secret: this.host.secret };
  }

  private begin(player: PlayerEntity, craft: BenchCraft, a: Partial<Record<string, unknown>>): string | null {
    const recipe = benchRecipe(craft, a.recipe);
    if (!recipe) return null;
    const p = this.craft(player, craft);
    const level = craftLevel(p.xp);
    const base = validBase(recipe, a.base);
    if (base === undefined) return null;
    const place = this.placeFor(player, craft);
    const problem = this.idle(player) ?? (typeof place === "string" ? place : null);
    if (problem || typeof place === "string") return problem;
    let stack: ItemStack | null = null;
    let rune: Bench["rune"] = null;
    let formula: Bench["formula"] = null;
    let more = 0;
    if (recipe.target === "gem" || recipe.target === "rune") {
      stack = Number.isInteger(a.target) ? (player.inventory.bag[a.target as number] ?? null) : null;
      if (!stack || ITEMS[stack.id]?.kind !== "equipment" || ITEMS[stack.id]!.burn) return "Læg det udstyr, du vil arbejde på, i tasken, og vælg det.";
    }
    if (recipe.target === "gem" && stack?.made?.gem) return "Der sidder allerede en sten i den.";
    if (recipe.target === "rune") {
      const raw = (a.rune ?? {}) as Partial<Rune>;
      if (!isRuneWhen(raw.when) || !isRuneWhat(raw.what) || ![1, 2, 3].includes(raw.power as number)) return "Vælg, hvad runen skal sige.";
      const power = raw.power as RunePower;
      more = Math.max(RUNE_WHENS[raw.when].level, RUNE_WHATS[raw.what].level, power === 1 ? 1 : power === 2 ? 5 : 10);
      if (power === 3 && !isRareId(a.rare)) return "En voldsom rune kræver et sjældent grundstof.";
      rune = { when: raw.when, what: raw.what, power };
    }
    if (recipe.target === "formula") {
      const mod = a.mod;
      const ability = a.ability;
      if (!isFormulaMod(mod) || typeof ability !== "string" || !knownAbilities(player.model, player.state.level, player.spec, player.lines ?? undefined).includes(ability as never)) return "Vælg den evne, du vil skrive om.";
      if (mod === "swift" && !ABILITIES[ability as keyof typeof ABILITIES].cast) return "Den evne skal ikke kastes, så den kan ikke blive hurtigere.";
      const written = Object.keys(player.skills.formulas ?? {});
      if (!written.includes(ability) && written.length >= formulaSlots(level)) return `Du kan kun holde styr på ${formulaSlots(level)} omskrevne evner. Glem en af de gamle først.`;
      more = FORMULA_MODS[mod].level;
      formula = { ability, mod };
    }
    const rare = isRareId(a.rare) && !(recipe.target === "gem" || recipe.target === "formula" || craft === "cooking" || recipe.material || recipe.id === "firewood") ? a.rare : null;
    if (craft === "alchemy" && rare && rare !== "elf_tear") return "Kun en alvetåre kan samle en bryg.";
    if (recipe.target === "rune" && rare && rune!.power < 3) return "Gem det sjældne grundstof til en voldsom rune.";
    const task = benchTask(recipe, base, more);
    if (task > level + SMITH_AHEAD) return `Det kræver ${CRAFTS[craft].name.toLocaleLowerCase("da")} ${task - SMITH_AHEAD}.`;
    const cost = benchCost(recipe, base, rare);
    const lacks = this.lacks(player, cost) ?? (recipe.target ? null : this.bagFull(player));
    if (lacks) return lacks;
    spendMaterials(player.inventory.pouch, cost);
    const work = startBench(recipe, base, rare, this.help(p), rune?.power ?? 1);
    work.score -= more > recipe.level ? Math.max(0, more - Math.max(level, recipe.level)) * 5 : 0;
    const again = { op: "begin", craft, recipe: recipe.id, ...(base ? { base } : {}), ...(rune ? { rune } : {}), ...(formula ?? {}) } as CraftAction;
    this.works.set(player.id, { kind: "bench", recipe, base, rare, work, stack, rune, formula, again, ...this.base(place.at, place.range, BENCH[craft].moods[work.mood]!.sign) });
    this.host.inventory(player.id);
    this.host.workEvent({ s: player.id, a: "bench", craft });
    this.send(player);
    return null;
  }

  /** Sværheden af det, der er i gang; en rune eller en omskrivning er så svær som sit sværeste ord. */
  private benchLevel(w: Bench): number {
    const effect = w.recipe.craft === "alchemy" ? effectOf((w.work.s as BrewState).effect) : undefined;
    if (effect) return effect.level;
    const more = w.rune ? Math.max(RUNE_WHENS[w.rune.when].level, RUNE_WHATS[w.rune.what].level, [1, 5, 10][w.rune.power - 1]!) : w.formula ? FORMULA_MODS[w.formula.mod].level : 0;
    return benchTask(w.recipe, w.base, more);
  }
  private benchKeyOf(w: Bench): string {
    if (w.recipe.craft === "alchemy") return (w.work.s as BrewState).effect ?? "sludge";
    return w.rune ? `rune:${w.rune.when}:${w.rune.what}` : w.formula ? `formula:${w.formula.mod}` : benchKey(w.recipe.id, w.base);
  }

  private act(player: PlayerEntity, act: string, aim: number[]): string | null {
    const w = this.works.get(player.id);
    if (w?.kind !== "bench") return null;
    if (this.host.time < w.readyAt) return null;
    const { craft } = w.recipe;
    const p = this.craft(player, craft);
    const rules = BENCH[craft];
    const chosen = rules.acts(w.work, w.recipe, this.help(p)).find((x) => x.id === act);
    if (!chosen) return null;
    if (!w.recipe.target) {
      const full = this.bagFull(player);
      if (full) return full;
    }
    const lacks = chosen.cost && this.lacks(player, chosen.cost);
    if (lacks) return lacks;
    const { say, ok } = benchStep(w.work, w.recipe, act, aim, this.help(p));
    if (!ok) {
      this.send(player);
      return say || null;
    }
    this.ready(w);
    if (chosen.cost) {
      spendMaterials(player.inventory.pouch, chosen.cost);
      this.host.inventory(player.id);
    }
    w.log.push(say);
    if (this.benchLevel(w) > craftLevel(p.xp) - 10) this.levelGrip(player, p, craft, chosen.grip, Math.min(1, novelty(p.done[this.benchKeyOf(w)] ?? 0)));
    this.host.workEvent({ s: player.id, a: w.work.failed ? "broken" : "bench", craft });
    if (benchDone(w.work)) this.finishBench(player, w);
    else this.send(player);
    return null;
  }

  private finishBench(player: PlayerEntity, w: Bench) {
    const { recipe, base, rare, work } = w;
    const { craft } = recipe;
    const p = this.craft(player, craft);
    let quality = benchQuality(work);
    // Det, man arbejdede på, kan være solgt eller smidt væk imens.
    if (quality !== null && w.stack && (!player.inventory.bag.includes(w.stack) || w.stack.n < 1)) {
      quality = null;
      w.log.push("Det, du arbejdede på, er her ikke mere.");
    }
    const key = this.benchKeyOf(w);
    const task = this.benchLevel(w);
    const lesson = learn(p, key, task, benchExecution(work));
    this.works.delete(player.id);
    const effect = craft === "alchemy" ? effectOf((work.s as BrewState).effect) : undefined;
    let title = effect?.name ?? benchTitle(recipe, base);
    let item: string | undefined;
    let made: Made | undefined;
    let n = 1;
    let text: string | undefined;
    if (quality === null) {
      this.refund(player, craft === "alchemy" ? {} : benchCost(recipe, base), rare);
      this.host.tell(player.id, `${title} mislykkedes, men du lærte af det.`);
    } else {
      if (w.stack) {
        made = { ...(w.stack.made ?? { q: 1, by: "" }) };
        if (w.rune) made.rune = { ...w.rune, wild: Math.round(Math.min(99, (work.s as RuneState).wild)), q: quality, by: player.state.name };
        else made.gem = { id: base as Gem, q: quality };
        w.stack.made = made;
        item = w.stack.id;
        title = itemTitle(item, made);
        text = made.rune && w.rune ? runeText(w.rune) : `Med ${baseInfo(base!).name}`;
      } else if (w.formula) {
        const { ability, mod } = w.formula;
        (player.skills.formulas ??= {})[ability] = { mod, q: quality, wild: Math.round(Math.min(99, (work.s as RuneState).wild)) };
        title = `${ABILITIES[ability as keyof typeof ABILITIES].name}: ${FORMULA_MODS[mod].name.toLocaleLowerCase("da")}`;
        text = FORMULA_MODS[mod].text;
      } else {
        ({ made, n } = this.give(player, effect ?? recipe, effect?.count ?? recipe.count, quality, base as Stuff | null, effect ? null : rare));
        item = effect ? effect.item : recipe.item;
        if (quality === 3 && made && ITEMS[item!]!.kind === "equipment") this.unnamed.set(player.id, { item: item!, metal: made.metal });
        const material = effect?.material ?? recipe.material;
        if (material) text = `${n} ${MATERIALS[material].name.toLocaleLowerCase("da")}`;
      }
      p.best[key] = Math.max(p.best[key] ?? 0, quality) as MadeQuality;
      this.host.crafted(player, craft, effect?.id ?? recipe.id, task, quality);
      this.host.tell(player.id, `Du har lavet: ${title} (${QUALITY_NAMES[quality].toLocaleLowerCase("da")}).`);
      if (quality >= 1 && discover(p, `mood:${work.mood}`)) this.host.tell(player.id, `Ny opdagelse i værkbogen. ${BENCH[craft].moods[work.mood]!.lesson}`);
      if (effect) this.noteBrew(player, p, effect.id, work.s as BrewState, quality);
      if (craft === "cooking") this.serve(player, p, recipe, work.s as CookState, quality);
    }
    this.levelUp(player, craft, lesson.level);
    this.host.workEvent({ s: player.id, a: quality === null ? "broken" : "finished", craft });
    this.host.inventory(player.id);
    this.host.skills(player.id);
    const nameable = quality === 3 && !!made && this.unnamed.get(player.id)?.item === item && !w.stack;
    this.host.work(player.id, { ...this.snapshot(player, w), title, result: { ok: quality !== null, xp: lesson.xp, ...(quality !== null ? { quality, n, nameable, ...(item ? { item } : {}), ...(made ? { made } : {}), ...(text ? { text } : {}) } : {}) } });
  }

  /** Stedet på kortet og den bedste vej dertil skrives i værkbogen. */
  private noteBrew(player: PlayerEntity, p: CraftProgress, id: string, s: BrewState, quality: MadeQuality) {
    if (discover(p, placeNote(id))) this.host.tell(player.id, `Du mærker stedet på dit kort over bryggene: ${effectOf(id)!.name}.`);
    if (quality < (p.best[id] ?? 0)) return;
    p.notes = p.notes.filter((note) => !note.startsWith(`path:${id}:`));
    p.notes.push(pathNote(id, s.path));
  }

  /** Den gode urt skrives ned, og de, der sidder med ved ilden, får en smagsprøve. */
  private serve(player: PlayerEntity, p: CraftProgress, recipe: BenchRecipe, s: CookState, quality: MadeQuality) {
    const best = tastes(recipe.id, this.host.secret)[0]!;
    if (s.spiced.includes(best) && discover(p, `${spiceNote(recipe.id)}:${best}`)) this.host.tell(player.id, `Ny opdagelse i værkbogen: ${recipe.name.toLocaleLowerCase("da")} smager bedst med ${MATERIALS[best].name.toLocaleLowerCase("da")}.`);
    const { tonic } = ITEMS[recipe.item!]!;
    for (const guest of this.host.near(player, TABLE_RANGE)) {
      if (!tonic || guest.state.dead || tonicActive(guest.skills.tonics?.food, this.now())) continue;
      (guest.skills.tonics ??= {}).food = { id: recipe.item!, q: Math.max(0, quality - 1) as MadeQuality, until: this.now() + tonic.minutes * 60_000 };
      guest.applyEquipment();
      this.host.skills(guest.id);
      this.host.notice(guest.id, `${player.state.name} deler ${recipe.name.toLocaleLowerCase("da")} med dig.`);
    }
  }

  // --- Sanke, skille ad og det, fjender har på sig ---

  private gather(player: PlayerEntity): string | null {
    const busy = this.idle(player);
    if (busy) return busy;
    const plant = plantInReach(player.body.state, this.host.night(), 0.6);
    if (!plant) return "Der er ikke noget at sanke her.";
    const craft = plantCraft(plant);
    const p = this.craft(player, craft);
    const name = MATERIALS[plant.yields].name.toLocaleLowerCase("da");
    if ((p.veins[plant.key]?.until ?? 0) > this.now()) return craft === "woodworking" ? "Du har lige taget det, træet kunne undvære." : "Der er ikke mere at plukke her endnu.";
    const needs = Math.max(1, plant.level - SMITH_AHEAD);
    if (craftLevel(p.xp) < needs) return `At få noget brugbart ud af ${name} kræver ${CRAFTS[craft].name.toLocaleLowerCase("da")} ${needs}.`;
    const w: Gather = { kind: "gather", plant, ...this.base(plant, plant.reach + 1.5, craft === "woodworking" ? "Du leder efter en gren, træet kan undvære." : "Du plukker med to fingre, tæt ved jorden.") };
    w.readyAt = this.host.time + GATHER_SECONDS;
    this.works.set(player.id, w);
    this.host.workEvent({ s: player.id, a: "gather", craft });
    this.send(player);
    return null;
  }

  private finishGather(player: PlayerEntity, { plant }: Gather) {
    const craft = plantCraft(plant);
    const p = this.craft(player, craft);
    const wood = craft === "woodworking";
    const grip = wood ? "read" : "gather";
    const haul: Pouch = {};
    addMaterial(haul, plant.yields, 1 + (plant.old ? 2 : wood ? 1 : 0) + (this.random() < 0.25 + 0.12 * gripLevel(p.grips[grip]) ? 1 : 0));
    if (plant.old && this.random() < 0.14) addMaterial(haul, "amber", 1);
    for (const id of MATERIAL_IDS) if (haul[id]) addMaterial(player.inventory.pouch, id, haul[id]!);
    const lesson = learn(p, `gather:${plant.yields}`, plant.level, 1, 0.15);
    rememberVein(p, plant.key, plant.yields, this.now() + (wood ? TREE_REST_MS : HERB_REST_MS));
    this.levelGrip(player, p, craft, grip, 0.4);
    this.works.delete(player.id);
    this.host.tell(player.id, `Du sanker ${materialText(haul)}.`);
    this.host.notice(player.id, `+ ${materialText(haul)}`);
    this.levelUp(player, craft, lesson.level);
    this.host.inventory(player.id);
    this.host.skills(player.id);
    this.host.work(player.id, null);
  }

  private salvage(player: PlayerEntity, i: unknown): string | null {
    const stack = Number.isInteger(i) ? player.inventory.bag[i as number] : null;
    const gives = stack && SALVAGE[stack.id];
    if (!stack || !gives) return "Det kan ikke skilles ad til noget brugbart.";
    const { n } = player.inventory.take(i as number, Infinity)!;
    const haul: Pouch = {};
    for (const id of MATERIAL_IDS) if (gives[id]) addMaterial(haul, id, gives[id]! * n);
    for (const id of MATERIAL_IDS) if (haul[id]) addMaterial(player.inventory.pouch, id, haul[id]!);
    this.host.tell(player.id, `Du skiller ${n} ${ITEMS[stack.id]!.name.toLocaleLowerCase("da")} ad og får ${materialText(haul)}.`);
    this.host.inventory(player.id);
    return null;
  }

  /** Et monster er faldet, og spilleren har del i det. */
  harvest(player: PlayerEntity, def: MonsterDef) {
    const brew = player.skills.tonics?.brew;
    const luck = tonicActive(brew, this.now()) ? (ITEMS[brew.id]!.tonic?.luck ?? 1) : 1;
    const { haul, rare } = harvest(def, player.state.level, this.random, luck);
    const got = materialText(haul);
    if (!got) return;
    for (const id of MATERIAL_IDS) if (haul[id]) addMaterial(player.inventory.pouch, id, haul[id]!);
    // Den, der ikke har rørt et fag, skal ikke have chatten fyldt med sener og ben.
    if (Object.values(player.skills.crafts ?? {}).some((c) => c.xp > 0) || rare) this.host.tell(player.id, `Du tager med fra ${def.name}: ${got}.`);
    if (rare) this.host.notice(player.id, `Et sjældent fund: ${MATERIALS[rare].name.toLocaleLowerCase("da")}!`);
    this.host.inventory(player.id);
  }

  private name(player: PlayerEntity, raw: unknown): string | null {
    const last = this.unnamed.get(player.id);
    if (!last) return "Du har ikke noget mesterværk, der mangler et navn.";
    const name = cleanMadeName(raw);
    if (!name) return "Navnet skal være på 2-24 bogstaver.";
    const stack = player.inventory.bag.find((s) => s?.id === last.item && s.made?.q === 3 && s.made.metal === last.metal && s.made.by === player.state.name && !s.made.name);
    if (!stack) return "Genstanden skal ligge i din taske, når du giver den navn.";
    stack.made = { ...stack.made!, name };
    this.unnamed.delete(player.id);
    this.host.tell(player.id, `Du giver det navn: ${name}.`);
    this.host.inventory(player.id);
    this.host.work(player.id, null);
    return null;
  }

  private buy(player: PlayerEntity, material: unknown, n: unknown): string | null {
    const def = isMaterialId(material) ? MATERIALS[material] : undefined;
    const shop = workshopAt(player.body.state, 1)?.shop;
    if (!isMaterialId(material) || !def?.price || !def.seller) return "Det er ikke til salg.";
    if (shop?.craft !== def.seller) return `Det sælges ved ${workshopOf(def.seller)!.name}.`;
    const count = Number.isInteger(n) ? Math.min(Math.max(n as number, 1), 20) : 1;
    const cost = def.price * SILVER * count;
    if (player.inventory.copper < cost) return "Du har ikke penge nok.";
    player.inventory.copper -= cost;
    addMaterial(player.inventory.pouch, material, count);
    this.host.inventory(player.id);
    return null;
  }

  // --- Fælles ---

  private ready(w: Work): boolean {
    if (this.host.time < w.readyAt) return false;
    w.readyAt = this.host.time + GRIP_SECONDS;
    w.touchedAt = this.host.time;
    return true;
  }

  private levelGrip(player: PlayerEntity, p: CraftProgress, craft: CraftId, grip: string, amount: number) {
    const level = practise(p, grip, amount);
    if (level) this.host.tell(player.id, `Dit håndelag i ${(CRAFT_GRIPS[craft] as Record<string, string>)[grip]!.toLocaleLowerCase("da")} er nu ${level}.`);
  }

  private levelUp(player: PlayerEntity, craft: CraftId, level: number | null) {
    if (!level) return;
    const text = `${CRAFTS[craft].name} er nu niveau ${level} (${craftRank(level).toLocaleLowerCase("da")}).`;
    this.host.notice(player.id, text);
    this.host.tell(player.id, text);
  }

  private snapshot(player: PlayerEntity, w: Work): WorkSnapshot {
    const log = w.log.slice(-4);
    if (w.kind === "mine") {
      const { ore, layer, effort, roof, heard, strain, haul } = w.work;
      return { craft: "mining", title: `Åre med ${MATERIALS[ore].name.toLocaleLowerCase("da")}`, log, mine: { ore, layer, effort, roof: Math.max(0, Math.round(roof)), sign: w.sign, strain: heard ? strain : null, haul: { ...haul } } };
    }
    if (w.kind === "routine") return { craft: w.job.craft, title: w.job.title, log, routine: { done: w.done, of: w.of } };
    if (w.kind === "gather") return { craft: plantCraft(w.plant), title: MATERIALS[w.plant.yields].name, log, gather: GATHER_SECONDS };
    if (w.kind === "bench") {
      const { craft } = w.recipe;
      const p = this.craft(player, craft);
      const rules = BENCH[craft];
      const h = this.help(p);
      const over = benchDone(w.work);
      return {
        craft, log, title: w.rune ? runeText(w.rune) : w.formula ? `${ABILITIES[w.formula.ability as keyof typeof ABILITIES].name}: ${FORMULA_MODS[w.formula.mod].name.toLocaleLowerCase("da")}` : benchTitle(w.recipe, w.base),
        bench: {
          recipe: w.recipe.id, step: w.work.step, steps: rules.steps, score: Math.round(w.work.score), meters: rules.meters(w.work, w.recipe, h), acts: over ? [] : rules.acts(w.work, w.recipe, h), picture: rules.picture(w.work, w.recipe, h),
          sign: over ? null : (rules.sign?.(w.work, w.recipe, h) ?? null), lesson: p.notes.includes(`mood:${w.work.mood}`) ? rules.moods[w.work.mood]!.lesson : null, again: w.again,
        },
      };
    }
    const title = `${smithName(w.recipe)} af ${METAL[w.metal].name}`;
    const { notes } = this.craft(player, "smithing");
    const { step, heat, form, score, quenched, mood } = w.work;
    return {
      craft: "smithing", title, log,
      smith: { recipe: w.recipe.id, metal: w.metal, step, heat: Math.round(heat), form: Math.round(form), score: Math.round(score), quenched, mood: notes.includes(moodNote(mood)) ? mood : null, known: notes.includes(metalNote(w.metal)) },
    };
  }

  private send(player: PlayerEntity) {
    const w = this.works.get(player.id);
    this.host.work(player.id, w ? this.snapshot(player, w) : null);
  }

  /** Lægger arbejdet fra sig: minen giver det, man nåede, og essen det halve metal. */
  leave(id: string) {
    const w = this.works.get(id);
    const player = this.host.player(id);
    if (!player) return;
    if (!w) return this.host.work(id, null);
    if (w.kind === "mine") return this.finishMine(player, w);
    this.works.delete(id);
    if (w.kind === "smith" || w.kind === "bench") {
      this.refund(player, w.kind === "smith" ? smithCost(w.recipe, w.metal) : benchCost(w.recipe, w.base), w.rare);
      this.host.notice(id, "Du lægger arbejdet fra dig og redder det halve.");
      this.host.inventory(id);
    }
    this.host.skills(id);
    this.host.work(id, null);
  }

  update() {
    if (this.works.size === 0) return;
    const { time } = this.host;
    for (const [id, w] of [...this.works]) {
      const player = this.host.player(id);
      if (!player) {
        this.works.delete(id);
        continue;
      }
      const { x, z } = player.body.state;
      const gone = player.state.dead || time - player.lastCombatAt < COMBAT_SECONDS || Math.hypot(x - w.at.x, z - w.at.z) > w.range || time - w.touchedAt > IDLE_SECONDS;
      if (gone) this.leave(id);
      else if (w.kind === "routine" && time >= w.readyAt) this.routineStep(player, w);
      else if (w.kind === "gather" && time >= w.readyAt) this.finishGather(player, w);
    }
  }

  // --- Spilmesteren ---

  setLevel(id: string, craft: CraftId, level: number, grip: number | null) {
    const player = this.host.player(id);
    if (!player) return;
    const p = this.craft(player, craft);
    p.xp = craftXp(level);
    if (grip) for (const g of Object.keys(CRAFT_GRIPS[craft])) p.grips[g] = gripPractice(grip);
    this.host.skills(id);
  }

  stock(id: string, n: number) {
    const player = this.host.player(id);
    if (!player) return;
    const pouch: Pouch = player.inventory.pouch;
    for (const m of MATERIAL_IDS as readonly MaterialId[]) addMaterial(pouch, m, n);
    this.host.inventory(id);
  }
}

import {
  ANVIL, ANVIL_RANGE, CRAFTS, CRAFT_GRIPS, INVENTORY_PROBLEM_TEXT, MATERIALS, MATERIAL_IDS, METAL, METAL_KNOWN, MINE_ACTS, ORE_LEVEL, QUALITY_NAMES, ROUTINE_MAX, ROUTINE_SECONDS, SMITH_ACTS, SMITH_AHEAD,
  SMITH_MOODS, VEIN_REST_MS, addMaterial, canRoutine, cleanMadeName, craftLevel, craftRank, craftXp, directionTo, discover, emptyCraft, gripPractice, isMaterialId, isMetal, isMineAct, isSmithAct,
  learn, materialText, metalNote, mineDone, mineStep, missingMaterial, moodNote, nearestVein, novelty, oreNeeds, practise, recipeKey, rememberVein, rockInReach, roofSign, routineQuality, smithCost,
  smithDone, smithExecution, smithName, smithRecipe, smithResult, smithStep, smithTask, spendMaterials, startMining, startSmithing,
  type CraftAction, type CraftId, type CraftProgress, type Lesson, type Made, type MaterialId, type Metal, type MineWork, type Pouch, type Rock, type SmithRecipe, type SmithWork, type WorkEvent, type WorkSnapshot,
  type ZoneId,
} from "@onlinerpg/shared";
import type { PlayerEntity } from "./PlayerEntity";

/** Det, fagene skal bruge fra zonen. */
interface Host {
  readonly zone: ZoneId;
  readonly time: number;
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
type Smith = Base & { kind: "smith"; recipe: SmithRecipe; metal: Metal; work: SmithWork; oil: number };
type Routine = Base & { kind: "routine"; recipe: SmithRecipe; metal: Metal; of: number; done: number; xp: number };
type Work = Mine | Smith | Routine;

/** Mindst så lang tid (s) mellem to greb og mellem to bank på en klippe. */
const GRIP_SECONDS = 1.5;
const KNOCK_SECONDS = 1.2;
/** Så længe (s) venter et arbejde på næste greb, før det lægges væk. */
const IDLE_SECONDS = 180;
/** Man arbejder ikke, mens nogen slår på en. */
const COMBAT_SECONDS = 4;

/** Minedrift og smedning i ét rum (6.160). Reglerne står i shared/crafting; her holdes styr på, hvem der er i gang med hvad. */
export class Crafting {
  private readonly works = new Map<string, Work>();
  private readonly knocked = new Map<string, number>();
  /** Det mesterværk, spilleren sidst lavede og endnu må navngive. */
  private readonly unnamed = new Map<string, { item: string; metal: Metal }>();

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
      case "forge":
      case "routine": {
        const recipe = smithRecipe(a.recipe);
        if (!recipe || !isMetal(a.metal)) return null;
        return a.op === "forge" ? this.forge(player, recipe, a.metal) : this.routine(player, recipe, a.metal, a.n);
      }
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

  private canForge(player: PlayerEntity, p: CraftProgress, recipe: SmithRecipe, metal: Metal): string | null {
    const busy = this.idle(player);
    if (busy) return busy;
    if (!this.atAnvil(player, 1)) return "Du skal stå ved ambolten hos Brand.";
    const task = smithTask(recipe, metal);
    if (task > craftLevel(p.xp) + SMITH_AHEAD) return `Det kræver smedning ${task - SMITH_AHEAD}.`;
    const missing = missingMaterial(player.inventory.pouch, smithCost(recipe, metal));
    return missing ? `Du mangler ${MATERIALS[missing].name.toLocaleLowerCase("da")}.` : null;
  }

  private forge(player: PlayerEntity, recipe: SmithRecipe, metal: Metal): string | null {
    const p = this.craft(player, "smithing");
    const problem = this.canForge(player, p, recipe, metal) ?? this.bagFull(player);
    if (problem) return problem;
    spendMaterials(player.inventory.pouch, smithCost(recipe, metal));
    const work = startSmithing(p, recipe, metal, this.random);
    this.works.set(player.id, { kind: "smith", recipe, metal, work, oil: 0, ...this.base(ANVIL, ANVIL_RANGE + 2, SMITH_MOODS[work.mood].sign) });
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
      this.refund(player, w);
      w.log.push(work.cracked ? "Emnet er ødelagt. Du redder det halve metal." : "Det blev aldrig formet færdigt. Du redder det halve metal.");
      this.host.tell(player.id, `${name} mislykkedes, men du lærte af det.`);
    } else {
      made = { q: quality, by: player.state.name, metal };
      player.inventory.put({ id: recipe.item, n: 1, made });
      p.best[key] = Math.max(p.best[key] ?? 0, quality) as Made["q"];
      if (quality === 3) this.unnamed.set(player.id, { item: recipe.item, metal });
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

  private refund(player: PlayerEntity, w: Smith) {
    const cost = smithCost(w.recipe, w.metal);
    for (const id of MATERIAL_IDS) {
      const back = id === "coal" ? 0 : Math.floor((cost[id] ?? 0) / 2);
      if (back > 0) addMaterial(player.inventory.pouch, id, back);
    }
  }

  private routine(player: PlayerEntity, recipe: SmithRecipe, metal: Metal, n: unknown): string | null {
    const p = this.craft(player, "smithing");
    if (!canRoutine(p, recipeKey(recipe.id, metal))) return "Det har du ikke gjort nok gange til at gøre det på rutinen.";
    const problem = this.canForge(player, p, recipe, metal) ?? this.bagFull(player);
    if (problem) return problem;
    const of = Number.isInteger(n) ? Math.min(Math.max(n as number, 1), ROUTINE_MAX) : 1;
    const w: Routine = { kind: "routine", recipe, metal, of, done: 0, xp: 0, ...this.base(ANVIL, ANVIL_RANGE + 2, "Hænderne kender arbejdet.") };
    w.readyAt = this.host.time + ROUTINE_SECONDS;
    this.works.set(player.id, w);
    this.send(player);
    return null;
  }

  private routineStep(player: PlayerEntity, w: Routine) {
    const p = this.craft(player, "smithing");
    const key = recipeKey(w.recipe.id, w.metal);
    const cost = smithCost(w.recipe, w.metal);
    const quality = routineQuality(p, key);
    const stop = missingMaterial(player.inventory.pouch, cost) ? "Der er ikke mere at arbejde med." : this.bagFull(player);
    if (!stop) {
      spendMaterials(player.inventory.pouch, cost);
      player.inventory.put({ id: w.recipe.item, n: 1, made: { q: quality, by: player.state.name, metal: w.metal } });
      const lesson = learn(p, key, smithTask(w.recipe, w.metal), 1, 0.1);
      w.xp += lesson.xp;
      this.levelUp(player, "smithing", lesson.level);
      w.done++;
      w.readyAt = this.host.time + ROUTINE_SECONDS;
      w.touchedAt = this.host.time;
      this.host.workEvent({ s: player.id, a: "hard" });
      this.host.inventory(player.id);
    } else w.log.push(stop);
    if (stop || w.done >= w.of) {
      this.works.delete(player.id);
      this.host.skills(player.id);
      this.host.work(player.id, { ...this.snapshot(player, w), result: { ok: w.done > 0, xp: w.xp, item: w.recipe.item, quality } });
    } else this.send(player);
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
    this.host.tell(player.id, `Du prenter navnet i metallet: ${name}.`);
    this.host.inventory(player.id);
    this.host.work(player.id, null);
    return null;
  }

  private buy(player: PlayerEntity, material: unknown, n: unknown): string | null {
    const price = isMaterialId(material) ? MATERIALS[material].price : undefined;
    if (!isMaterialId(material) || !price) return "Det sælger Brand ikke.";
    if (!this.atAnvil(player, 1)) return "Du skal stå ved Brands smedje.";
    const count = Number.isInteger(n) ? Math.min(Math.max(n as number, 1), 20) : 1;
    if (player.inventory.gold < price * count) return "Du har ikke guld nok.";
    player.inventory.gold -= price * count;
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
    const title = `${smithName(w.recipe)} af ${METAL[w.metal].name}`;
    if (w.kind === "routine") return { craft: "smithing", title, log, routine: { done: w.done, of: w.of } };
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
    if (w.kind === "smith") {
      this.refund(player, w);
      this.host.notice(id, "Du lægger arbejdet fra dig og redder det halve metal.");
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
